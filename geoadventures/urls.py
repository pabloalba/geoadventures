from django.contrib import admin
from django.contrib.auth.decorators import login_required
from django.urls import include, path
from django.views.generic import RedirectView, TemplateView

from accounts.views import home, user_settings

urlpatterns = [
    path("", home, name="home"),
    path(
        "adventures/",
        login_required(TemplateView.as_view(template_name="adventures.html")),
        name="adventures",
    ),
    path("settings/", user_settings, name="settings"),
    path(
        "manifest.webmanifest",
        TemplateView.as_view(
            template_name="manifest.webmanifest", content_type="application/manifest+json"
        ),
        name="manifest",
    ),
    # Served from the root so the service worker's scope covers the whole app.
    path(
        "sw.js",
        TemplateView.as_view(template_name="sw.js", content_type="text/javascript"),
        name="service-worker",
    ),
    path("offline/", TemplateView.as_view(template_name="offline.html"), name="offline"),
    # The home page is the login page: it holds the only way in, the Google button.
    path(
        "accounts/login/",
        RedirectView.as_view(pattern_name="home", query_string=True),
        name="account_login",
    ),
    path("accounts/", include("allauth.urls")),
    path("admin/", admin.site.urls),
]
