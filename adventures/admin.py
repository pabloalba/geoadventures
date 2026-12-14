from django.contrib import admin

from .models import Adventure, Attempt, Option, Playthrough, Waypoint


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


@admin.register(Playthrough)
class PlaythroughAdmin(admin.ModelAdmin):
    list_display = ("adventure", "user", "started_at", "finished_at")
    search_fields = ("adventure__name", "user__name", "user__email")


@admin.register(Attempt)
class AttemptAdmin(admin.ModelAdmin):
    list_display = ("waypoint", "playthrough", "is_correct", "created_at")
    list_filter = ("is_correct",)
