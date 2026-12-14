import unicodedata

from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404, HttpResponse, HttpResponseBadRequest
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_POST

from .forms import AdventureForm, WaypointForm, option_formset
from .models import TAG_ICONS, Adventure, Attempt, Playthrough, Waypoint


def playable(user):
    """The adventures the user can play: the public ones and their own."""
    return Adventure.objects.filter(Q(visibility=Adventure.Visibility.PUBLIC) | Q(created_by=user))


@login_required
def adventures_map(request):
    """The map of adventures: the public ones and the user's own (also private), each at
    its first waypoint. Adventures without waypoints have no place on the map yet."""
    adventures = playable(request.user).prefetch_related("waypoints")
    adventures = [adventure for adventure in adventures if adventure.waypoints.all()]
    # The ones on the map the user has started.
    played = set(request.user.playthroughs.values_list("adventure_id", flat=True)) & {
        adventure.pk for adventure in adventures
    }
    # The points completed in each of them: one segment per point, filled when done.
    done = dict(
        Attempt.objects.filter(playthrough__user=request.user, is_correct=True)
        .values("playthrough__adventure_id")
        .annotate(count=Count("waypoint", distinct=True))
        .values_list("playthrough__adventure_id", "count")
    )
    for adventure in adventures:
        if adventure.pk in played:
            adventure.done = done.get(adventure.pk, 0)
            adventure.progress = [
                number < adventure.done for number in range(len(adventure.waypoints.all()))
            ]
    markers = [
        {
            "id": adventure.pk,
            "name": adventure.name,
            "lat": adventure.waypoints.all()[0].lat,
            "lng": adventure.waypoints.all()[0].lng,
            "mine": adventure.created_by_id == request.user.pk,
            "played": adventure.pk in played,
        }
        for adventure in adventures
    ]
    return render(
        request,
        "adventures.html",
        {"adventures": adventures, "markers": markers, "played": played},
    )


def play_states(user, adventure):
    """The adventure's waypoints, each with its number and its state for the user: done
    (its quest answered right), blocked (in sequential adventures, every waypoint after
    the first one not done) or available. Also the number of the waypoint to complete
    before the blocked ones (None if none is blocked)."""
    done = set(
        Attempt.objects.filter(
            playthrough__user=user, playthrough__adventure=adventure, is_correct=True
        ).values_list("waypoint_id", flat=True)
    )
    waypoints = list(adventure.waypoints.all())
    next_number = None
    for number, waypoint in enumerate(waypoints, 1):
        waypoint.number = number
        if waypoint.pk in done:
            waypoint.state = "done"
        elif next_number:
            waypoint.state = "blocked"
        else:
            waypoint.state = "available"
            if adventure.is_sequential:
                next_number = number
    return waypoints, next_number


@login_required
def adventure_play(request, pk):
    """Play an adventure: a public one or one of the user's own. POST starts it (or
    continues it, if already started). GET shows the map of its waypoints, by state."""
    adventure = get_object_or_404(playable(request.user), pk=pk)
    if request.method == "POST":
        Playthrough.objects.get_or_create(user=request.user, adventure=adventure)
        return redirect("adventure-play", adventure.pk)
    waypoints, next_number = play_states(request.user, adventure)
    return render(
        request,
        "adventure_play.html",
        {
            "adventure": adventure,
            "waypoints": waypoints,
            "next_number": next_number,
            "states": {waypoint.state for waypoint in waypoints},
            "points": [
                {**marker(waypoint, waypoint.number), "state": waypoint.state}
                for waypoint in waypoints
            ],
        },
    )


@login_required
@require_POST
def adventure_progress_delete(request, pk):
    """Deletes the user's play of an adventure, with its answers: the adventure goes back
    to not played."""
    Playthrough.objects.filter(user=request.user, adventure_id=pk).delete()
    return redirect("adventures")


@login_required
def waypoint_quest(request, pk, waypoint_pk):
    """A waypoint's page, from play mode: its name, image and description, and the button
    to play its quest. The page enables the button when the player is close enough."""
    adventure = get_object_or_404(playable(request.user), pk=pk)
    waypoints, next_number = play_states(request.user, adventure)
    waypoint = next((w for w in waypoints if w.pk == waypoint_pk), None)
    if waypoint is None:
        raise Http404
    return render(
        request,
        "waypoint_quest.html",
        {
            "adventure": adventure,
            "waypoint": waypoint,
            "count": len(waypoints),
            "next_number": next_number,
        },
    )


@login_required
def waypoint_quest_play(request, pk, waypoint_pk):
    """Playing a waypoint's quest. Not built yet: the page says so."""
    adventure = get_object_or_404(playable(request.user), pk=pk)
    waypoint = get_object_or_404(adventure.waypoints, pk=waypoint_pk)
    return render(
        request, "waypoint_quest_play.html", {"adventure": adventure, "waypoint": waypoint}
    )


@login_required
def my_adventures(request):
    tab = "created" if request.GET.get("tab") == "created" else "played"
    if tab == "created":
        adventures = sorted(
            request.user.adventures.order_by("pk").prefetch_related("waypoints"),
            key=lambda adventure: sort_key(adventure.name),
        )
    else:
        # The most recently started first.
        adventures = (
            playable(request.user)
            .filter(playthroughs__user=request.user)
            .order_by("-playthroughs__started_at")
            .prefetch_related("waypoints")
        )
    return render(request, "my_adventures.html", {"tab": tab, "adventures": adventures})


def sort_key(text):
    """Sorts text alphabetically ignoring case and accents: "Ávila" goes with the A's."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


@login_required
def adventure_edit(request, pk=None):
    """Create an adventure (without pk) or edit one of the user's own."""
    if pk is None:
        adventure = Adventure(created_by=request.user)
    else:
        adventure = get_object_or_404(Adventure, pk=pk, created_by=request.user)

    if request.method == "POST":
        form = AdventureForm(request.POST, request.FILES, instance=adventure)
        if form.is_valid():
            with transaction.atomic():
                adventure = form.save()
            if pk is None:
                # A new adventure goes on to get its waypoints.
                return redirect(reverse("waypoints", args=[adventure.pk]) + "?saved=1")
            return redirect(reverse("my-adventures") + "?tab=created")
    else:
        form = AdventureForm(instance=adventure)

    tags = [
        {"slug": slug, "icon": TAG_ICONS[slug], "label": label}
        for slug, label in form.fields["tags"].choices
    ]
    return render(
        request,
        "adventure_edit.html",
        {
            "form": form,
            "adventure": adventure,
            "tags": tags,
            "selected_tags": form["tags"].value() or [],
        },
    )


def own_adventure(request, pk):
    return get_object_or_404(Adventure, pk=pk, created_by=request.user)


def marker(waypoint, number):
    return {
        "id": waypoint.pk,
        "name": waypoint.name,
        "lat": waypoint.lat,
        "lng": waypoint.lng,
        "number": number,
    }


@login_required
def waypoints(request, pk):
    adventure = own_adventure(request, pk)
    waypoints = adventure.waypoints.prefetch_related("options")
    return render(
        request,
        "waypoints.html",
        {
            "adventure": adventure,
            "waypoints": waypoints,
            "markers": [marker(w, n) for n, w in enumerate(waypoints, 1)],
            "saved": "saved" in request.GET,
        },
    )


@login_required
@require_POST
def waypoint_order(request, pk):
    """Stores a new order of the adventure's waypoints: every waypoint id, in order."""
    adventure = own_adventure(request, pk)
    ids = request.POST.getlist("ids")
    waypoints = {str(w.pk): w for w in adventure.waypoints.all()}
    if sorted(ids) != sorted(waypoints):
        return HttpResponseBadRequest()
    for order, waypoint_id in enumerate(ids):
        waypoints[waypoint_id].order = order
    Waypoint.objects.bulk_update(waypoints.values(), ["order"])
    return HttpResponse(status=204)


@login_required
def waypoint_edit(request, pk, waypoint_pk=None):
    """Create a waypoint (without waypoint_pk) or edit one, with its quest's options."""
    adventure = own_adventure(request, pk)
    others = list(adventure.waypoints.all())
    if waypoint_pk is None:
        waypoint = Waypoint(adventure=adventure)
        number = len(others) + 1
    else:
        waypoint = get_object_or_404(Waypoint, pk=waypoint_pk, adventure=adventure)
        number = others.index(waypoint) + 1
    # A quest without options starts with two empty ones.
    OptionFormSet = option_formset(extra=0 if waypoint.pk and waypoint.options.exists() else 2)

    if request.method == "POST":
        form = WaypointForm(request.POST, request.FILES, instance=waypoint)
        options = OptionFormSet(request.POST, request.FILES, instance=waypoint, prefix="options")
        is_choice = form.data.get("quest_type") == Waypoint.QuestType.CHOICE
        # Options only matter (and are only checked) in multiple choice quests.
        if form.is_valid() and (not is_choice or options.is_valid()):
            with transaction.atomic():
                save_waypoint(form, options if is_choice else None)
            return redirect("waypoints", adventure.pk)
    else:
        form = WaypointForm(instance=waypoint)
        options = OptionFormSet(instance=waypoint, prefix="options")

    return render(
        request,
        "waypoint_edit.html",
        {
            "adventure": adventure,
            "waypoint": waypoint,
            "number": number,
            "form": form,
            "options": options,
            "map_data": {
                "number": number,
                "others": [marker(w, n) for n, w in enumerate(others, 1) if w != waypoint],
            },
        },
    )


def save_waypoint(form, options):
    """Saves the waypoint and, for a multiple choice quest, its options (options is None
    for other quests: their options are deleted)."""
    waypoint = form.save(commit=False)
    if waypoint.pk is None:
        last = waypoint.adventure.waypoints.order_by("-order").first()
        waypoint.order = last.order + 1 if last else 0
    waypoint.save()
    if options is None:
        waypoint.options.all().delete()
        return
    for option_form in options.deleted_forms:
        if option_form.instance.pk:
            option_form.instance.delete()
    for order, option_form in enumerate(options.kept_forms()):
        option = option_form.save(commit=False)
        option.waypoint = waypoint
        option.order = order
        option.is_correct = option_form.prefix == options.correct
        option.save()


@login_required
@require_POST
def waypoint_delete(request, pk, waypoint_pk):
    adventure = own_adventure(request, pk)
    get_object_or_404(Waypoint, pk=waypoint_pk, adventure=adventure).delete()
    return redirect("waypoints", adventure.pk)
