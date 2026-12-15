from io import BytesIO
from math import asin, cos, radians, sin, sqrt
from pathlib import PurePosixPath
from uuid import uuid4

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import models, transaction
from django.db.models.signals import post_delete, pre_save
from django.utils.translation import gettext_lazy as _
from PIL import Image, ImageOps

# Adventures store the English slug; users see the icon and the label in their language.
TAGS = [
    ("animals", "🐾", _("Animals")),
    ("architecture", "🏛️", _("Architecture")),
    ("art", "🎨", _("Art")),
    ("neighborhood", "🏘️", _("Neighborhood")),
    ("path", "🛤️", _("Path")),
    ("science", "🔬", _("Science")),
    ("food-and-drink", "🍽️", _("Food and drink")),
    ("sports", "⚽", _("Sports")),
    ("education", "🎓", _("Education")),
    ("exercise", "🏃", _("Exercise")),
    ("entertainment", "🎭", _("Entertainment")),
    ("scary", "👻", _("Scary")),
    ("history", "📜", _("History")),
    ("tribute", "🎗️", _("Tribute")),
    ("humor", "😂", _("Humor")),
    ("indoors", "🏠", _("Indoors")),
    ("games", "🎲", _("Games")),
    ("mystery", "🕵️", _("Mystery")),
    ("music", "🎵", _("Music")),
    ("storytelling", "📖", _("Storytelling")),
    ("nature", "🌿", _("Nature")),
    ("kids", "🧸", _("For kids")),
    ("park", "🌳", _("Park")),
    ("walking-tour", "🚶", _("Walking tour")),
    ("driving-tour", "🚗", _("Driving tour")),
    ("series", "🔗", _("Series")),
    ("sustainability", "♻️", _("Sustainability")),
    ("technology", "💻", _("Technology")),
    ("tourism", "📸", _("Tourism")),
    ("travel", "✈️", _("Travel")),
    ("wildlife", "🦊", _("Wildlife")),
]
TAG_ICONS = {slug: icon for slug, icon, _label in TAGS}
TAG_LABELS = {slug: label for slug, _icon, label in TAGS}
TAG_CHOICES = [(slug, label) for slug, _icon, label in TAGS]


def adventure_image_path(instance, filename):
    # Used by every image of the app (adventures, quests, options).
    # A random name: uploads never collide and the user's file name is not published.
    # Always .jpg: every stored image is a JPEG (see process_image).
    return f"adventures/{uuid4().hex}.jpg"


def thumbnail_name(image_name):
    """The image's thumbnail is stored beside it: adventures/abc.jpg -> adventures/abc_th.jpg."""
    path = PurePosixPath(image_name)
    return str(path.with_name(f"{path.stem}_th.jpg"))


# Longest side of stored images; static/js/image-picker.js shrinks photos to the same size
# before uploading them.
IMAGE_MAX_SIDE = 1600
# Square, the size of the cards' photo (96 CSS px) on 3x phone screens.
THUMBNAIL_SIDE = 288


def to_jpeg(image, quality):
    if image.mode != "RGB":
        # JPEG has no transparency: transparent areas become white, not black.
        background = Image.new("RGB", image.size, "white")
        background.paste(image, mask=image.convert("RGBA"))
        image = background
    output = BytesIO()
    image.save(output, "JPEG", quality=quality, optimize=True)
    return output.getvalue()


def process_image(image_file):
    """The image to store and its thumbnail, both JPEG.

    A JPEG already within IMAGE_MAX_SIDE is kept as it is, metadata (EXIF) included: the
    image returned is None. Any other image is converted: upright as the photo was taken,
    at most IMAGE_MAX_SIDE, without metadata. The thumbnail is an upright square of the
    image's centre."""
    image_file.seek(0)
    with Image.open(image_file) as image:
        keep = image.format == "JPEG" and max(image.size) <= IMAGE_MAX_SIDE
        # Big JPEGs are decoded at a reduced scale: faster and much less memory.
        image.draft("RGB", (IMAGE_MAX_SIDE, IMAGE_MAX_SIDE))
        image = ImageOps.exif_transpose(image)
        image.thumbnail((IMAGE_MAX_SIDE, IMAGE_MAX_SIDE), Image.Resampling.LANCZOS)
        thumbnail = ImageOps.fit(image, (THUMBNAIL_SIDE, THUMBNAIL_SIDE), Image.Resampling.LANCZOS)
        converted = None if keep else to_jpeg(image, quality=85)
    image_file.seek(0)
    return converted, to_jpeg(thumbnail, quality=80)


class ImagesModel(models.Model):
    """A model whose image fields (named in image_fields) are processed on upload: each
    image is stored as a JPEG (see process_image) with a square thumbnail beside it.
    Replaced, removed or deleted images are deleted from disk (see the signals below)."""

    image_fields = ()

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        # A new upload (not stored yet) is replaced by its converted JPEG, if it needed
        # one. The thumbnail is named after the image, whose final name is known only once
        # it is stored.
        thumbnails = {}
        for name in self.image_fields:
            image = getattr(self, name)
            if image and not image._committed:
                converted, thumbnails[name] = process_image(image)
                if converted:
                    setattr(self, name, ContentFile(converted, name="image"))
        super().save(*args, **kwargs)
        for name, thumbnail in thumbnails.items():
            image = getattr(self, name)
            image.storage.save(thumbnail_name(image.name), ContentFile(thumbnail))

    @property
    def thumbnail_url(self):
        return self.image.storage.url(thumbnail_name(self.image.name)) if self.image else ""


def distance_m(a, b):
    """Great-circle distance between two quests, in metres (haversine)."""
    lat1, lng1, lat2, lng2 = map(radians, (a.lat, a.lng, b.lat, b.lng))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2
    return 2 * 6_371_000 * asin(sqrt(h))


class Adventure(ImagesModel):
    class Visibility(models.TextChoices):
        PUBLIC = "public", _("Public")
        PRIVATE = "private", _("Private")

    class EstimatedTime(models.TextChoices):
        UP_TO_30 = "0-30", _("0–30 min")
        UP_TO_60 = "31-60", _("31–60 min")
        UP_TO_120 = "61-120", _("61–120 min")
        OVER_120 = "120+", _("120+ min")

    # How close the player must be to a quest to unlock it; 0 means from any distance.
    class UnlockDistance(models.IntegerChoices):
        M10 = 10, _("10 m")
        M50 = 50, _("50 m")
        M100 = 100, _("100 m")
        KM1 = 1000, _("1 km")
        ANY = 0, _("Any distance")

    name = models.CharField(_("name"), max_length=120)
    description = models.TextField(_("description"), blank=True)
    image = models.ImageField(_("image"), upload_to=adventure_image_path, blank=True)
    visibility = models.CharField(
        _("visibility"), max_length=10, choices=Visibility, default=Visibility.PUBLIC
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="adventures",
        verbose_name=_("created by"),
    )
    estimated_time = models.CharField(
        _("estimated time"),
        max_length=10,
        choices=EstimatedTime,
        default=EstimatedTime.UP_TO_60,
    )
    # A list of slugs from TAGS.
    tags = models.JSONField(_("tags"), default=list, blank=True)
    # Sequential: the quests must be reached in order, each one unlocks the next.
    is_sequential = models.BooleanField(_("sequential"), default=False)
    unlock_distance_m = models.PositiveIntegerField(
        _("distance to unlock a quest"),
        choices=UnlockDistance,
        default=UnlockDistance.M50,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    image_fields = ("image",)

    class Meta:
        verbose_name = _("adventure")
        verbose_name_plural = _("adventures")

    def __str__(self):
        return self.name

    def tag_list(self):
        """The tags' icons and labels, in alphabetical order in the user's language."""
        tags = [
            {"slug": slug, "icon": TAG_ICONS[slug], "label": TAG_LABELS[slug]}
            for slug in self.tags
            if slug in TAG_LABELS
        ]
        return sorted(tags, key=lambda tag: str(tag["label"]).casefold())

    # Both read quests.all(), so a list of adventures can prefetch them.
    @property
    def quest_count(self):
        return len(self.quests.all())

    @property
    def distance_km(self):
        """Length of the straight lines joining the quests in order."""
        quests = list(self.quests.all())
        return sum(distance_m(a, b) for a, b in zip(quests, quests[1:])) / 1000


class Invitation(models.Model):
    """Someone invited to a private adventure, by email: they see it once they sign in with
    that email, even if they have no account yet. Stored in lowercase."""

    adventure = models.ForeignKey(
        Adventure,
        on_delete=models.CASCADE,
        related_name="invitations",
        verbose_name=_("adventure"),
    )
    email = models.EmailField(_("email"))

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["adventure", "email"], name="unique_invitation")
        ]
        verbose_name = _("invitation")
        verbose_name_plural = _("invitations")

    def __str__(self):
        return f"{self.adventure} · {self.email}"


class Quest(ImagesModel):
    class ChallengeType(models.TextChoices):
        FREE = "free", _("Free response")
        CHOICE = "choice", _("Multiple choice")
        COMPLETE = "complete", _("Mark as complete")

    adventure = models.ForeignKey(
        Adventure,
        on_delete=models.CASCADE,
        related_name="quests",
        verbose_name=_("adventure"),
    )
    # Not unique: reordering rewrites every quest's order at once.
    order = models.PositiveIntegerField(_("order"), default=0)
    name = models.CharField(_("name"), max_length=120)
    lat = models.FloatField(_("latitude"))
    lng = models.FloatField(_("longitude"))
    description = models.TextField(_("description"), blank=True)
    image = models.ImageField(_("image"), upload_to=adventure_image_path, blank=True)
    challenge_type = models.CharField(
        _("type of challenge"), max_length=10, choices=ChallengeType, default=ChallengeType.FREE
    )
    # The question (free response, multiple choice) or the task (mark as complete).
    challenge_text = models.TextField(_("challenge"), blank=True)
    challenge_image = models.ImageField(
        _("challenge image"), upload_to=adventure_image_path, blank=True
    )
    # Free response only: one accepted answer per line.
    accepted_answers = models.TextField(_("accepted answers"), blank=True)

    image_fields = ("image", "challenge_image")

    class Meta:
        ordering = ["order", "pk"]
        verbose_name = _("quest")
        verbose_name_plural = _("quests")

    def __str__(self):
        return self.name


class Option(ImagesModel):
    """An option of a multiple choice challenge: a text, an image or both."""

    quest = models.ForeignKey(
        Quest,
        on_delete=models.CASCADE,
        related_name="options",
        verbose_name=_("quest"),
    )
    order = models.PositiveIntegerField(_("order"), default=0)
    text = models.CharField(_("text"), max_length=200, blank=True)
    image = models.ImageField(_("image"), upload_to=adventure_image_path, blank=True)
    is_correct = models.BooleanField(_("correct"), default=False)

    image_fields = ("image",)

    class Meta:
        ordering = ["order", "pk"]
        verbose_name = _("option")
        verbose_name_plural = _("options")

    def __str__(self):
        return self.text or f"#{self.order + 1}"


class Playthrough(models.Model):
    """A user's play of an adventure, created when they start it. One per user and
    adventure: playing again continues it."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="playthroughs",
        verbose_name=_("user"),
    )
    adventure = models.ForeignKey(
        Adventure,
        on_delete=models.CASCADE,
        related_name="playthroughs",
        verbose_name=_("adventure"),
    )
    started_at = models.DateTimeField(_("started at"), auto_now_add=True)
    finished_at = models.DateTimeField(_("finished at"), null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "adventure"], name="unique_playthrough")
        ]
        verbose_name = _("playthrough")
        verbose_name_plural = _("playthroughs")

    def __str__(self):
        return f"{self.user} · {self.adventure}"


class Attempt(models.Model):
    """An answer given to a quest's challenge during a playthrough. Every attempt is kept:
    a quest is done once it has a correct one."""

    playthrough = models.ForeignKey(
        Playthrough,
        on_delete=models.CASCADE,
        related_name="attempts",
        verbose_name=_("playthrough"),
    )
    quest = models.ForeignKey(
        Quest,
        on_delete=models.CASCADE,
        related_name="attempts",
        verbose_name=_("quest"),
    )
    given = models.TextField(_("answer given"), blank=True)
    is_correct = models.BooleanField(_("correct"), default=False)
    # Made on a quest that was blocked: it doesn't unblock the next quest.
    out_of_order = models.BooleanField(_("out of order"), default=False)
    created_at = models.DateTimeField(_("created at"), auto_now_add=True)

    class Meta:
        verbose_name = _("attempt")
        verbose_name_plural = _("attempts")

    def __str__(self):
        return f"{self.playthrough} · {self.quest}"


# Django never deletes a file by itself. These remove the images and their thumbnails when
# a model stops using them, once the database change is committed, so a failed save never
# loses a file. Deleting an adventure deletes its quests and options one by one, so
# their images go too.


def delete_image_on_commit(storage, name):
    def delete():
        storage.delete(name)
        storage.delete(thumbnail_name(name))

    transaction.on_commit(delete)


def delete_replaced_images(sender, instance, **kwargs):
    if instance.pk is None:
        return
    old = sender.objects.filter(pk=instance.pk).values(*sender.image_fields).first() or {}
    for name in sender.image_fields:
        image = getattr(instance, name)
        if old.get(name) and old[name] != image.name:
            delete_image_on_commit(image.storage, old[name])


def delete_images(sender, instance, **kwargs):
    for name in sender.image_fields:
        image = getattr(instance, name)
        if image:
            delete_image_on_commit(image.storage, image.name)


for model in (Adventure, Quest, Option):
    pre_save.connect(delete_replaced_images, sender=model)
    post_delete.connect(delete_images, sender=model)
