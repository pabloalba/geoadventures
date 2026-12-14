from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse

from .forms import AdventureForm
from .models import TAG_ICONS, Adventure


@login_required
def my_adventures(request):
    tab = "created" if request.GET.get("tab") == "created" else "played"
    if tab == "created":
        adventures = request.user.adventures.order_by("-updated_at")
    else:
        # Nothing can be played yet.
        adventures = Adventure.objects.none()
    return render(request, "my_adventures.html", {"tab": tab, "adventures": adventures})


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
            adventure = form.save()
            return redirect(reverse("adventure-edit", args=[adventure.pk]) + "?saved=1")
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
            "saved": "saved" in request.GET,
        },
    )
