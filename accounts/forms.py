from django import forms
from django.conf import settings

from .models import User


class SettingsForm(forms.ModelForm):
    # Unlike the model, the form asks for an explicit choice: no "browser's language" option.
    language = forms.ChoiceField(choices=settings.LANGUAGES, widget=forms.RadioSelect)

    class Meta:
        model = User
        fields = ["name", "language"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["name"].required = True
