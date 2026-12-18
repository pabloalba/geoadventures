from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render
from django.urls import reverse

from .forms import SettingsForm


def home(request):
    if request.user.is_authenticated:
        return redirect("adventures")
    return render(request, "home.html")


def privacy(request):
    # One template per language: a legal text reads better whole than split into strings.
    template = "privacy_es.html" if request.LANGUAGE_CODE == "es" else "privacy_en.html"
    return render(request, template, {"controller": settings.PRIVACY_CONTROLLER})


def terms(request):
    template = "terms_es.html" if request.LANGUAGE_CODE == "es" else "terms_en.html"
    return render(request, template, {"controller": settings.PRIVACY_CONTROLLER})


@login_required
def user_settings(request):
    if request.method == "POST":
        form = SettingsForm(request.POST, instance=request.user)
        if form.is_valid():
            form.save()
            # A fresh request, so the page shows in the newly chosen language.
            return redirect(reverse("settings") + "?saved=1")
    else:
        # Without a stored language, preselect the one in use (the browser's).
        form = SettingsForm(
            instance=request.user,
            initial={"language": request.user.language or request.LANGUAGE_CODE},
        )
    return render(
        request, "settings.html", {"form": form, "saved": "saved" in request.GET}
    )
