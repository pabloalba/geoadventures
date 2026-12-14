from io import BytesIO
from pathlib import PurePosixPath
from uuid import uuid4

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import models, transaction
from django.db.models.signals import post_delete, pre_save
from django.dispatch import receiver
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


def adventure_image_path(adventure, filename):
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
# Square, the size of the adventure cards' photo (96 CSS px) on 3x phone screens.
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


class Adventure(models.Model):
    class Visibility(models.TextChoices):
        PUBLIC = "public", _("Public")
        PRIVATE = "private", _("Private")

    class EstimatedTime(models.TextChoices):
        UP_TO_30 = "0-30", _("0–30 min")
        UP_TO_60 = "31-60", _("31–60 min")
        UP_TO_120 = "61-120", _("61–120 min")
        OVER_120 = "120+", _("120+ min")

    # How close the player must be to a point to unlock it; 0 means from any distance.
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
    # Sequential: the points must be reached in order, each one unlocks the next.
    is_sequential = models.BooleanField(_("sequential"), default=False)
    unlock_distance_m = models.PositiveIntegerField(
        _("distance to unlock a point"),
        choices=UnlockDistance,
        default=UnlockDistance.M50,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("adventure")
        verbose_name_plural = _("adventures")

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        # A new upload (not stored yet) is replaced by its converted JPEG, if it needed one.
        # The thumbnail is named after the image, whose final name is known only once it
        # is stored.
        thumbnail = None
        if self.image and not self.image._committed:
            converted, thumbnail = process_image(self.image)
            if converted:
                self.image = ContentFile(converted, name="image")
        super().save(*args, **kwargs)
        if thumbnail:
            self.image.storage.save(thumbnail_name(self.image.name), ContentFile(thumbnail))

    @property
    def thumbnail_url(self):
        return self.image.storage.url(thumbnail_name(self.image.name)) if self.image else ""

    def tag_list(self):
        """The tags' icons and labels, in alphabetical order in the user's language."""
        tags = [
            {"slug": slug, "icon": TAG_ICONS[slug], "label": TAG_LABELS[slug]}
            for slug in self.tags
            if slug in TAG_LABELS
        ]
        return sorted(tags, key=lambda tag: str(tag["label"]).casefold())

    # Placeholders until adventures have points.
    distance_km = 0
    point_count = 0


# Django never deletes a file by itself. These remove the image and its thumbnail when the
# adventure stops using them, once the database change is committed, so a failed save
# never loses a file.


def delete_image_on_commit(storage, name):
    def delete():
        storage.delete(name)
        storage.delete(thumbnail_name(name))

    transaction.on_commit(delete)


@receiver(pre_save, sender=Adventure)
def delete_replaced_image(sender, instance, **kwargs):
    if instance.pk is None:
        return
    old = sender.objects.filter(pk=instance.pk).values_list("image", flat=True).first()
    if old and old != instance.image.name:
        delete_image_on_commit(instance.image.storage, old)


@receiver(post_delete, sender=Adventure)
def delete_image(sender, instance, **kwargs):
    if instance.image:
        delete_image_on_commit(instance.image.storage, instance.image.name)
