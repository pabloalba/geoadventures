from django.utils import translation


def user_language_middleware(get_response):
    """Use the logged-in user's stored language instead of the browser's, if they set one."""

    def middleware(request):
        user = request.user
        if user.is_authenticated and user.language:
            translation.activate(user.language)
            request.LANGUAGE_CODE = user.language
        return get_response(request)

    return middleware
