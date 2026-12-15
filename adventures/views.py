import unicodedata

from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404, HttpResponse, HttpResponseBadRequest
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .forms import AdventureForm, QuestForm, option_formset
from .models import TAG_ICONS, TAGS, Adventure, Attempt, Invitation, Playthrough, Quest


def playable(user):
    """The adventures the user can play: the public ones, their own and the private ones
    they are invited to (by their email)."""
    allowed = Q(visibility=Adventure.Visibility.PUBLIC) | Q(created_by=user)
    if user.email:
        # A subquery, not a join: joining the invitations would repeat adventures.
        invited = Invitation.objects.filter(email=user.email.lower()).values("adventure")
        allowed |= Q(visibility=Adventure.Visibility.PRIVATE, pk__in=invited)
    return Adventure.objects.filter(allowed)


@login_required
def adventures_map(request):
    """The map of adventures: the ones the user can play (see playable), each at its
    first quest. Adventures without quests have no place on the map yet."""
    adventures = playable(request.user).prefetch_related("quests")
    adventures = [adventure for adventure in adventures if adventure.quests.all()]
    # The ones on the map the user has started.
    played = set(request.user.playthroughs.values_list("adventure_id", flat=True)) & {
        adventure.pk for adventure in adventures
    }
    # The started ones the user has finished.
    completed = played & set(
        request.user.playthroughs.filter(finished_at__isnull=False).values_list(
            "adventure_id", flat=True
        )
    )
    # The quests completed in each of them: one segment per quest, filled when done.
    done = dict(
        Attempt.objects.filter(playthrough__user=request.user, is_correct=True)
        .values("playthrough__adventure_id")
        .annotate(count=Count("quest", distinct=True))
        .values_list("playthrough__adventure_id", "count")
    )
    for adventure in adventures:
        if adventure.pk in played:
            adventure.done = done.get(adventure.pk, 0)
            adventure.progress = [
                number < adventure.done for number in range(len(adventure.quests.all()))
            ]
    markers = [
        {
            "id": adventure.pk,
            "name": adventure.name,
            "lat": adventure.quests.all()[0].lat,
            "lng": adventure.quests.all()[0].lng,
            "mine": adventure.created_by_id == request.user.pk,
            "played": adventure.pk in played,
            "completed": adventure.pk in completed,
            # For the filters.
            "time": adventure.estimated_time,
            "sequential": adventure.is_sequential,
            "tags": adventure.tags,
        }
        for adventure in adventures
    ]
    # The filters' tags, in alphabetical order in the user's language.
    tags = sorted(
        ({"slug": slug, "icon": icon, "label": label} for slug, icon, label in TAGS),
        key=lambda tag: str(tag["label"]).casefold(),
    )
    return render(
        request,
        "adventures.html",
        {
            "adventures": adventures,
            "markers": markers,
            "played": played,
            "completed": completed,
            "estimated_times": Adventure.EstimatedTime.choices,
            "tags": tags,
        },
    )


def play_states(user, adventure):
    """The adventure's quests, each with its number and its state for the user: done
    (its challenge answered right), blocked (in sequential adventures, every quest after
    the first one not completed in order) or available. A quest answered right while
    blocked is done but doesn't unblock the next ones. Also the number of the quest to
    complete before the blocked ones (None if none is blocked)."""
    correct = Attempt.objects.filter(
        playthrough__user=user, playthrough__adventure=adventure, is_correct=True
    )
    done = set(correct.values_list("quest_id", flat=True))
    done_in_order = set(
        correct.filter(out_of_order=False).values_list("quest_id", flat=True)
    )
    quests = list(adventure.quests.all())
    next_number = None
    for number, quest in enumerate(quests, 1):
        quest.number = number
        if adventure.is_sequential and next_number is None and quest.pk not in done_in_order:
            next_number = number
            quest.state = "done" if quest.pk in done else "available"
        elif quest.pk in done:
            quest.state = "done"
        else:
            quest.state = "blocked" if next_number else "available"
    return quests, next_number


@login_required
def adventure_play(request, pk):
    """Play an adventure the user can play (see playable). POST starts it (or
    continues it, if already started). GET shows the map of its quests, by state."""
    adventure = get_object_or_404(playable(request.user), pk=pk)
    if request.method == "POST":
        Playthrough.objects.get_or_create(user=request.user, adventure=adventure)
        return redirect("adventure-play", adventure.pk)
    quests, next_number = play_states(request.user, adventure)
    return render(
        request,
        "adventure_play.html",
        {
            "adventure": adventure,
            "quests": quests,
            "next_number": next_number,
            "states": {quest.state for quest in quests},
            "points": [
                {**marker(quest, quest.number), "state": quest.state}
                for quest in quests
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
def quest_page(request, pk, quest_pk):
    """A quest's page, from play mode: its name, image and description, and the button
    to play its challenge. The page enables the button when the player is close enough."""
    adventure = get_object_or_404(playable(request.user), pk=pk)
    quests, next_number = play_states(request.user, adventure)
    quest = next((q for q in quests if q.pk == quest_pk), None)
    if quest is None:
        raise Http404
    return render(
        request,
        "quest.html",
        {
            "adventure": adventure,
            "quest": quest,
            "count": len(quests),
            "next_number": next_number,
        },
    )


@login_required
def quest_challenge(request, pk, quest_pk):
    """A quest's challenge: the question (or task) and its answer. POST checks the answer,
    stores it as an attempt and comes back with ?attempt=<id>, which shows whether it was
    right. Blocked quests can be played too (the quest page asks first), but their
    attempts don't unblock the next quest. How close the player is is checked only on the
    quest page (cheating is not a concern)."""
    adventure = get_object_or_404(playable(request.user), pk=pk)
    quests, next_number = play_states(request.user, adventure)
    quest = next((q for q in quests if q.pk == quest_pk), None)
    if quest is None:
        raise Http404
    options = list(quest.options.all())

    if request.method == "POST":
        given, is_correct = check_answer(quest, options, request.POST.get("answer", ""))
        if given is None:
            return redirect("quest-challenge", adventure.pk, quest.pk)
        playthrough, _created = Playthrough.objects.get_or_create(
            user=request.user, adventure=adventure
        )
        attempt = Attempt.objects.create(
            playthrough=playthrough, quest=quest, given=given,
            is_correct=is_correct,
            out_of_order=quest.state == "blocked",
        )
        if is_correct and not playthrough.finished_at:
            done = set(
                playthrough.attempts.filter(is_correct=True).values_list("quest_id", flat=True)
            )
            if done >= {q.pk for q in quests}:
                playthrough.finished_at = attempt.created_at
                playthrough.save(update_fields=["finished_at"])
        url = reverse("quest-challenge", args=[adventure.pk, quest.pk])
        return redirect(f"{url}?attempt={attempt.pk}")

    # The attempt just made, to show its result and keep a wrong answer in the form.
    attempt = None
    if request.GET.get("attempt", "").isdigit():
        attempt = (
            Attempt.objects.filter(
                pk=request.GET["attempt"], quest=quest, playthrough__user=request.user
            )
            .select_related("playthrough")
            .first()
        )
    return render(
        request,
        "quest_challenge.html",
        {
            "adventure": adventure,
            "quest": quest,
            "count": len(quests),
            "options": options,
            "has_option_images": any(option.image for option in options),
            "attempt": attempt,
            # The answer that completed the last quest finished the adventure.
            "finished": attempt is not None
            and attempt.playthrough.finished_at == attempt.created_at,
        },
    )


def normalize_answer(text):
    """Compares free answers ignoring case, accents and extra spaces."""
    return " ".join(sort_key(text).split())


def check_answer(quest, options, answer):
    """What to store as the answer given (None if there is no answer) and whether it is
    right. Multiple choice answers are the chosen option's id."""
    if quest.challenge_type == Quest.ChallengeType.COMPLETE:
        return "", True
    if quest.challenge_type == Quest.ChallengeType.CHOICE:
        option = next((o for o in options if str(o.pk) == answer), None)
        return (str(option.pk), option.is_correct) if option else (None, False)
    answer = answer.strip()
    if not answer:
        return None, False
    accepted = {normalize_answer(line) for line in quest.accepted_answers.splitlines()}
    accepted.discard("")
    return answer, normalize_answer(answer) in accepted


@login_required
def my_adventures(request):
    tab = "created" if request.GET.get("tab") == "created" else "played"
    if tab == "created":
        adventures = sorted(
            request.user.adventures.order_by("pk").prefetch_related("quests"),
            key=lambda adventure: sort_key(adventure.name),
        )
    else:
        # The most recently started first.
        adventures = (
            playable(request.user)
            .filter(playthroughs__user=request.user)
            .order_by("-playthroughs__started_at")
            .prefetch_related("quests")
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
                # A new adventure goes on to get its quests.
                return redirect(reverse("quests", args=[adventure.pk]) + "?saved=1")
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
            "players": player_count(adventure, request.user) if adventure.pk else 0,
        },
    )


@login_required
@require_POST
def adventure_delete(request, pk):
    own_adventure(request, pk).delete()
    return redirect(reverse("my-adventures") + "?tab=created")


def own_adventure(request, pk):
    return get_object_or_404(Adventure, pk=pk, created_by=request.user)


def player_count(adventure, author):
    """How many people, other than its author, have started the adventure: the author's
    changes apply to them at once."""
    return adventure.playthroughs.exclude(user=author).count()


def finish_playthroughs(adventure):
    """Marks as finished the playthroughs whose player has done every quest left (all of
    them, when no quest is left), at the time of their last right answer (now, without
    one). Called when a quest is deleted. Adding quests never unfinishes a playthrough."""
    quest_ids = set(adventure.quests.values_list("pk", flat=True))
    for playthrough in adventure.playthroughs.filter(finished_at__isnull=True):
        right = playthrough.attempts.filter(is_correct=True)
        if set(right.values_list("quest_id", flat=True)) >= quest_ids:
            last = right.order_by("-created_at").first()
            playthrough.finished_at = last.created_at if last else timezone.now()
            playthrough.save(update_fields=["finished_at"])


def marker(quest, number):
    return {
        "id": quest.pk,
        "name": quest.name,
        "lat": quest.lat,
        "lng": quest.lng,
        "number": number,
    }


@login_required
def quests(request, pk):
    adventure = own_adventure(request, pk)
    quests = adventure.quests.prefetch_related("options")
    return render(
        request,
        "quests.html",
        {
            "adventure": adventure,
            "quests": quests,
            "markers": [marker(q, n) for n, q in enumerate(quests, 1)],
            "saved": "saved" in request.GET,
            "players": player_count(adventure, request.user),
        },
    )


@login_required
@require_POST
def quest_order(request, pk):
    """Stores a new order of the adventure's quests: every quest id, in order."""
    adventure = own_adventure(request, pk)
    ids = request.POST.getlist("ids")
    quests = {str(q.pk): q for q in adventure.quests.all()}
    if sorted(ids) != sorted(quests):
        return HttpResponseBadRequest()
    for order, quest_id in enumerate(ids):
        quests[quest_id].order = order
    Quest.objects.bulk_update(quests.values(), ["order"])
    return HttpResponse(status=204)


@login_required
def quest_edit(request, pk, quest_pk=None):
    """Create a quest (without quest_pk) or edit one, with its challenge's options."""
    adventure = own_adventure(request, pk)
    others = list(adventure.quests.all())
    if quest_pk is None:
        quest = Quest(adventure=adventure)
        number = len(others) + 1
    else:
        quest = get_object_or_404(Quest, pk=quest_pk, adventure=adventure)
        number = others.index(quest) + 1
    # A challenge without options starts with two empty ones.
    OptionFormSet = option_formset(extra=0 if quest.pk and quest.options.exists() else 2)

    if request.method == "POST":
        form = QuestForm(request.POST, request.FILES, instance=quest)
        options = OptionFormSet(request.POST, request.FILES, instance=quest, prefix="options")
        is_choice = form.data.get("challenge_type") == Quest.ChallengeType.CHOICE
        # Options only matter (and are only checked) in multiple choice challenges.
        if form.is_valid() and (not is_choice or options.is_valid()):
            with transaction.atomic():
                save_quest(form, options if is_choice else None)
            return redirect("quests", adventure.pk)
    else:
        form = QuestForm(instance=quest)
        options = OptionFormSet(instance=quest, prefix="options")

    return render(
        request,
        "quest_edit.html",
        {
            "adventure": adventure,
            "quest": quest,
            "number": number,
            "form": form,
            "options": options,
            "map_data": {
                "number": number,
                "others": [marker(q, n) for n, q in enumerate(others, 1) if q != quest],
            },
        },
    )


def save_quest(form, options):
    """Saves the quest and, for a multiple choice challenge, its options (options is None
    for other challenges: their options are deleted)."""
    quest = form.save(commit=False)
    if quest.pk is None:
        last = quest.adventure.quests.order_by("-order").first()
        quest.order = last.order + 1 if last else 0
    quest.save()
    if options is None:
        quest.options.all().delete()
        return
    for option_form in options.deleted_forms:
        if option_form.instance.pk:
            option_form.instance.delete()
    for order, option_form in enumerate(options.kept_forms()):
        option = option_form.save(commit=False)
        option.quest = quest
        option.order = order
        option.is_correct = option_form.prefix == options.correct
        option.save()


@login_required
@require_POST
def quest_delete(request, pk, quest_pk):
    adventure = own_adventure(request, pk)
    quest = get_object_or_404(Quest, pk=quest_pk, adventure=adventure)
    with transaction.atomic():
        quest.delete()
        finish_playthroughs(adventure)
    return redirect("quests", adventure.pk)
