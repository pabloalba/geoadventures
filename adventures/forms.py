from django import forms
from django.utils.translation import gettext_lazy as _

from .models import TAG_CHOICES, Adventure, Option, Quest


class AdventureForm(forms.ModelForm):
    tags = forms.MultipleChoiceField(choices=TAG_CHOICES, required=False)
    is_sequential = forms.TypedChoiceField(
        choices=[("0", ""), ("1", "")], coerce=lambda value: value == "1"
    )

    class Meta:
        model = Adventure
        fields = [
            "name",
            "description",
            "image",
            "visibility",
            "estimated_time",
            "is_sequential",
            "unlock_distance_m",
            "tags",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.initial["is_sequential"] = "1" if self.instance.is_sequential else "0"
        # In alphabetical order in the user's language.
        self.fields["tags"].choices = sorted(TAG_CHOICES, key=lambda c: str(c[1]).casefold())


class QuestForm(forms.ModelForm):
    class Meta:
        model = Quest
        fields = [
            "name",
            "lat",
            "lng",
            "description",
            "image",
            "challenge_type",
            "challenge_text",
            "challenge_image",
            "accepted_answers",
        ]
        widgets = {"lat": forms.HiddenInput, "lng": forms.HiddenInput}

    def clean(self):
        cleaned = super().clean()
        lat, lng = cleaned.get("lat"), cleaned.get("lng")
        if lat is not None and lng is not None and not (-90 <= lat <= 90 and -180 <= lng <= 180):
            self.add_error("lat", _("The position is outside the map."))
        challenge_type = cleaned.get("challenge_type")
        if challenge_type in (Quest.ChallengeType.FREE, Quest.ChallengeType.CHOICE) and not cleaned.get(
            "challenge_text", ""
        ).strip():
            self.add_error("challenge_text", _("Write the question."))
        if challenge_type == Quest.ChallengeType.FREE and not accepted_answers(
            cleaned.get("accepted_answers", "")
        ):
            self.add_error("accepted_answers", _("Write at least one accepted answer."))
        return cleaned


def accepted_answers(text):
    """The accepted answers of a free response challenge: one per non-empty line."""
    return [line.strip() for line in text.splitlines() if line.strip()]


class OptionForm(forms.ModelForm):
    class Meta:
        model = Option
        fields = ["text", "image"]

    def clean(self):
        cleaned = super().clean()
        if not cleaned.get("text", "").strip() and not cleaned.get("image"):
            raise forms.ValidationError(_("Write a text or add an image."))
        return cleaned


class BaseOptionFormSet(forms.BaseInlineFormSet):
    """The options of a multiple choice challenge. Which one is correct comes from a single
    radio group named "correct" whose value is the prefix of the correct option's form,
    so only one option can be correct."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.correct = self.data.get("correct") if self.is_bound else next(
            (form.prefix for form in self.forms if form.instance.is_correct), None
        )

    def kept_forms(self):
        """The options to store, in order: saved ones and new ones filled in, not deleted."""
        return [
            form
            for form in self.forms
            if (form.instance.pk or form.has_changed()) and not self._should_delete_form(form)
        ]

    def clean(self):
        super().clean()
        if any(self.errors):
            return
        kept = self.kept_forms()
        if len(kept) < 2:
            raise forms.ValidationError(_("Add at least two options."))
        if self.correct not in {form.prefix for form in kept}:
            raise forms.ValidationError(_("Mark the correct option."))


def option_formset(extra):
    return forms.inlineformset_factory(
        Quest,
        Option,
        form=OptionForm,
        formset=BaseOptionFormSet,
        extra=extra,
        can_delete=True,
    )
