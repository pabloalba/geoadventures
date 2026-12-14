from django import forms

from .models import TAG_CHOICES, Adventure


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
