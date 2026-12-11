from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.utils.translation import gettext_lazy as _

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    fieldsets = (
        (None, {"fields": ("username", "password")}),
        (_("Personal info"), {"fields": ("name", "email", "language")}),
        *BaseUserAdmin.fieldsets[2:],
    )
    list_display = ("username", "email", "name", "language", "is_staff")
    search_fields = ("username", "name", "email")
