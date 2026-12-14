from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView, TemplateView

from accounts.views import home, user_settings
from adventures.views import (
    adventure_edit,
    adventure_play,
    adventure_progress_delete,
    adventures_map,
    my_adventures,
    waypoint_delete,
    waypoint_edit,
    waypoint_order,
    waypoint_quest,
    waypoint_quest_play,
    waypoints,
)

urlpatterns = [
    path("", home, name="home"),
    path("adventures/", adventures_map, name="adventures"),
    path("my-adventures/", my_adventures, name="my-adventures"),
    path("adventures/new/", adventure_edit, name="adventure-create"),
    path("adventures/<int:pk>/edit/", adventure_edit, name="adventure-edit"),
    path("adventures/<int:pk>/play/", adventure_play, name="adventure-play"),
    path(
        "adventures/<int:pk>/progress/delete/",
        adventure_progress_delete,
        name="adventure-progress-delete",
    ),
    path("adventures/<int:pk>/waypoints/", waypoints, name="waypoints"),
    path("adventures/<int:pk>/waypoints/order/", waypoint_order, name="waypoint-order"),
    path("adventures/<int:pk>/waypoints/new/", waypoint_edit, name="waypoint-create"),
    path(
        "adventures/<int:pk>/waypoints/<int:waypoint_pk>/edit/",
        waypoint_edit,
        name="waypoint-edit",
    ),
    path(
        "adventures/<int:pk>/waypoints/<int:waypoint_pk>/delete/",
        waypoint_delete,
        name="waypoint-delete",
    ),
    path(
        "adventures/<int:pk>/waypoints/<int:waypoint_pk>/quest/",
        waypoint_quest,
        name="waypoint-quest",
    ),
    path(
        "adventures/<int:pk>/waypoints/<int:waypoint_pk>/quest/play/",
        waypoint_quest_play,
        name="waypoint-quest-play",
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

# In production nginx serves the uploaded files; static() adds nothing when DEBUG is off.
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
