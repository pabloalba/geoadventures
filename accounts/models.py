from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils.translation import gettext_lazy as _


class User(AbstractUser):
    # A single display name replaces AbstractUser's first and last names.
    first_name = None
    last_name = None
    name = models.CharField(_("name"), max_length=150, blank=True)
    # Empty means no preference: the browser's language is used.
    language = models.CharField(
        _("language"), max_length=10, choices=settings.LANGUAGES, blank=True
    )

    def __str__(self):
        return self.name or self.username

    def get_full_name(self):
        return self.name

    def get_short_name(self):
        return self.name
