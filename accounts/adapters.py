from allauth.account.adapter import DefaultAccountAdapter
from allauth.socialaccount.adapter import DefaultSocialAccountAdapter


class AccountAdapter(DefaultAccountAdapter):
    def add_message(self, *args, **kwargs):
        # The app shows no flash messages, so allauth's would pile up in the session unseen.
        pass


class SocialAccountAdapter(DefaultSocialAccountAdapter):
    def populate_user(self, request, sociallogin, data):
        user = super().populate_user(request, sociallogin, data)
        user.name = sociallogin.account.extra_data.get("name", "")
        return user
