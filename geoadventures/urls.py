from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView, TemplateView

from accounts.views import home, privacy, terms, user_settings
from adventures.views import (
    adventure_delete,
    adventure_edit,
    adventure_import,
    adventure_play,
    adventure_progress_delete,
    adventures_map,
    guest_migrate,
    quest_delete,
    quest_edit,
    quest_order,
    quest_challenge,
    quest_page,
    quests,
)

urlpatterns = [
    path("", home, name="home"),
    path("adventures/", adventures_map, name="adventures"),
    path("guest/migrate/", guest_migrate, name="guest-migrate"),
    path("adventures/new/", adventure_edit, name="adventure-create"),
    # Hidden: no page links to it.
    path("adventures/import/", adventure_import, name="adventure-import"),
    path("adventures/<int:pk>/edit/", adventure_edit, name="adventure-edit"),
    path("adventures/<int:pk>/delete/", adventure_delete, name="adventure-delete"),
    path("adventures/<int:pk>/play/", adventure_play, name="adventure-play"),
    path(
        "adventures/<int:pk>/progress/delete/",
        adventure_progress_delete,
        name="adventure-progress-delete",
    ),
    path("adventures/<int:pk>/quests/", quests, name="quests"),
    path("adventures/<int:pk>/quests/order/", quest_order, name="quest-order"),
    path("adventures/<int:pk>/quests/new/", quest_edit, name="quest-create"),
    path(
        "adventures/<int:pk>/quests/<int:quest_pk>/edit/",
        quest_edit,
        name="quest-edit",
    ),
    path(
        "adventures/<int:pk>/quests/<int:quest_pk>/delete/",
        quest_delete,
        name="quest-delete",
    ),
    path("adventures/<int:pk>/quests/<int:quest_pk>/", quest_page, name="quest"),
    path(
        "adventures/<int:pk>/quests/<int:quest_pk>/challenge/",
        quest_challenge,
        name="quest-challenge",
    ),
    path("privacy/", privacy, name="privacy"),
    path("terms/", terms, name="terms"),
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
