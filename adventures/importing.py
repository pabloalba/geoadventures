"""Import an adventure from a zip: an adventure.json and the images it names.

adventure.json has the fields of Adventure, a list of quests with the fields of Quest and,
for multiple choice challenges, a list of options with the fields of Option. Image fields
are paths inside the zip, or "" for none:

    {"format": "geoadventures", "version": 1,
     "name": "…", "description": "…", "image": "images/cover.jpg",
     "quests": [{"name": "…", "lat": 40.4, "lng": -3.6, "description": "…", "image": "",
                 "challenge_type": "choice", "challenge_text": "…", "challenge_image": "",
                 "accepted_answers": "",
                 "options": [{"text": "…", "image": "", "is_correct": true}]}]}

Optional adventure fields (visibility, estimated_time, is_sequential, unlock_distance_m,
tags) take the model's defaults when missing, except visibility: imports are private until
their author publishes them. Everything is checked with the same forms as the editor
before anything is stored, so an invalid zip stores nothing.
"""

import json
import zipfile
from pathlib import PurePosixPath

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.utils.translation import gettext as _

from .forms import AdventureForm, OptionForm, QuestForm
from .models import Adventure, Option, Quest

FORMAT = "geoadventures"
VERSION = 1
# Limits on what is read from the zip, uncompressed, so a crafted zip can't fill the memory.
MAX_JSON_SIZE = 2 * 1024 * 1024
MAX_IMAGE_SIZE = 20 * 1024 * 1024
MAX_TOTAL_SIZE = 200 * 1024 * 1024


class InvalidZip(Exception):
    """The zip can't be imported; the message says why, for the user."""


class Zip:
    """Reads the members of the uploaded zip, within the size limits."""

    def __init__(self, uploaded):
        try:
            self.zip = zipfile.ZipFile(uploaded)
        except (zipfile.BadZipFile, OSError):
            raise InvalidZip(_("The file is not a zip."))
        self.total = 0

    def read(self, name, limit):
        try:
            info = self.zip.getinfo(name)
        except KeyError:
            raise InvalidZip(_("The zip has no file %(name)s.") % {"name": name})
        self.total += info.file_size
        if info.file_size > limit or self.total > MAX_TOTAL_SIZE:
            raise InvalidZip(_("The file %(name)s is too big.") % {"name": name})
        with self.zip.open(info) as member:
            # file_size is what the zip claims: read no more than that.
            data = member.read(info.file_size + 1)
        if len(data) > info.file_size:
            raise InvalidZip(_("The file %(name)s is too big.") % {"name": name})
        return data

    def image(self, path):
        """The image at that path as an upload, or None when path is empty."""
        if not path:
            return None
        if not isinstance(path, str):
            raise InvalidZip(_("An image path is not valid."))
        data = self.read(path, MAX_IMAGE_SIZE)
        return SimpleUploadedFile(PurePosixPath(path).name, data)


def form_errors(form):
    """A form's errors as one line: "field: message; …"."""
    return "; ".join(
        f"{form.fields[field].label if field in form.fields else _('options')}: {' '.join(errors)}"
        if field != "__all__"
        else " ".join(errors)
        for field, errors in form.errors.items()
    )


def text(value):
    """A text field: strings as they are, nothing as ""."""
    return "" if value is None else str(value)


def adventure_form(data, archive, user):
    is_sequential = data.get("is_sequential", False)
    fields = {
        "name": text(data.get("name")),
        "description": text(data.get("description")),
        "visibility": data.get("visibility") or Adventure.Visibility.PRIVATE,
        "estimated_time": data.get("estimated_time") or Adventure.EstimatedTime.UP_TO_60,
        "is_sequential": "1" if is_sequential is True else "0",
        "unlock_distance_m": data.get("unlock_distance_m", Adventure.UnlockDistance.M50),
        "tags": data.get("tags") or [],
    }
    files = {"image": archive.image(data.get("image"))}
    form = AdventureForm(fields, files, instance=Adventure(created_by=user))
    if not form.is_valid():
        raise InvalidZip(_("The adventure is not valid: %(errors)s") % {"errors": form_errors(form)})
    return form


def quest_forms(data, archive, adventure, number):
    """The quest's form and its options' forms (none unless it is multiple choice)."""
    if not isinstance(data, dict):
        raise InvalidZip(_("Quest %(number)d is not valid.") % {"number": number})
    fields = {
        "name": text(data.get("name")),
        "lat": data.get("lat"),
        "lng": data.get("lng"),
        "description": text(data.get("description")),
        "challenge_type": data.get("challenge_type") or Quest.ChallengeType.FREE,
        "challenge_text": text(data.get("challenge_text")),
        "accepted_answers": text(data.get("accepted_answers")),
    }
    files = {
        "image": archive.image(data.get("image")),
        "challenge_image": archive.image(data.get("challenge_image")),
    }
    form = QuestForm(fields, files, instance=Quest(adventure=adventure))

    def invalid(errors):
        name = fields["name"] or "?"
        return InvalidZip(
            _("Quest %(number)d (%(name)s) is not valid: %(errors)s")
            % {"number": number, "name": name, "errors": errors}
        )

    if not form.is_valid():
        raise invalid(form_errors(form))
    if form.cleaned_data["challenge_type"] != Quest.ChallengeType.CHOICE:
        return form, []

    options = []
    for option in data.get("options") or []:
        if not isinstance(option, dict):
            raise invalid(_("an option is not valid."))
        option_form = OptionForm(
            {"text": text(option.get("text"))},
            {"image": archive.image(option.get("image"))},
            instance=Option(is_correct=option.get("is_correct") is True),
        )
        if not option_form.is_valid():
            raise invalid(form_errors(option_form))
        options.append(option_form)
    # The same rules as the editor's options (BaseOptionFormSet).
    if len(options) < 2:
        raise invalid(_("Add at least two options."))
    if sum(option.instance.is_correct for option in options) != 1:
        raise invalid(_("Mark one option, and only one, as the correct one."))
    return form, options


def import_adventure(uploaded, user):
    """Creates the adventure in the uploaded zip, owned by user, and returns it. Raises
    InvalidZip, having stored nothing, if the zip is not valid."""
    archive = Zip(uploaded)
    try:
        data = json.loads(archive.read("adventure.json", MAX_JSON_SIZE))
    except (ValueError, UnicodeDecodeError):
        raise InvalidZip(_("adventure.json is not valid JSON."))
    if not isinstance(data, dict) or data.get("format") != FORMAT:
        raise InvalidZip(_("adventure.json is not a GeoAdventures adventure."))
    if data.get("version") != VERSION:
        raise InvalidZip(
            _("This version of the format is not supported: %(version)s")
            % {"version": data.get("version")}
        )
    quests = data.get("quests") or []
    if not isinstance(quests, list):
        raise InvalidZip(_("The quests are not valid."))

    form = adventure_form(data, archive, user)
    adventure = form.instance
    forms = [quest_forms(quest, archive, adventure, n) for n, quest in enumerate(quests, 1)]

    with transaction.atomic():
        adventure = form.save()
        for order, (quest_form, option_forms) in enumerate(forms):
            quest = quest_form.save(commit=False)
            quest.adventure = adventure
            quest.order = order
            quest.save()
            for option_order, option_form in enumerate(option_forms):
                option = option_form.save(commit=False)
                option.quest = quest
                option.order = option_order
                option.save()
    return adventure
