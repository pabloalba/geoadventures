from django.contrib import admin

from .models import Adventure


@admin.register(Adventure)
class AdventureAdmin(admin.ModelAdmin):
    list_display = ("name", "created_by", "visibility", "is_sequential", "updated_at")
    list_filter = ("visibility", "is_sequential")
    search_fields = ("name", "description")
