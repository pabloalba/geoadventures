from django.contrib import admin

from .models import Adventure, Option, Waypoint


@admin.register(Adventure)
class AdventureAdmin(admin.ModelAdmin):
    list_display = ("name", "created_by", "visibility", "is_sequential", "updated_at")
    list_filter = ("visibility", "is_sequential")
    search_fields = ("name", "description")


class OptionInline(admin.TabularInline):
    model = Option
    extra = 0


@admin.register(Waypoint)
class WaypointAdmin(admin.ModelAdmin):
    list_display = ("name", "adventure", "order", "quest_type")
    list_filter = ("quest_type",)
    search_fields = ("name", "description", "quest_text")
    inlines = [OptionInline]
