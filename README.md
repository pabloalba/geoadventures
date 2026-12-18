# GeoAdventures

Create and play adventures: a series of geo-positioned points, each with a question.
A mobile-first PWA, made to be played on a phone.
See [docs/tech-assessment.md](docs/tech-assessment.md) for the stack and design decisions.

## Development

Requires [uv](https://docs.astral.sh/uv/) and Python 3.12+.

```sh
uv sync
uv run manage.py migrate
uv run manage.py runserver
```

The app is at http://localhost:8000.

HTMX and Leaflet are vendored in `static/vendor/`; there is no JS build step.

## Translations

The app is in English and Spanish; the language follows the browser's (English otherwise).
Every user-visible text must be translatable: `{% translate %}` / `{% blocktranslate %}` in
templates, `gettext` / `gettext_lazy` in Python. After changing texts, update and compile the
Spanish catalog (needs GNU gettext) and commit both `django.po` and `django.mo`:

```sh
uv run manage.py makemessages -l es --ignore=.venv --ignore=staticfiles -e html,webmanifest,js,py
# translate the new entries in locale/es/LC_MESSAGES/django.po
uv run manage.py compilemessages --ignore=.venv
```

## Configuration

| Variable               | Default               | Notes                         |
|------------------------|-----------------------|-------------------------------|
| `DJANGO_DEBUG`         | `1`                   | Set to `0` in production.     |
| `DJANGO_SECRET_KEY`    | dev key if debug on   | Required when debug is off.   |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated.              |
| `GOOGLE_CLIENT_ID`     | empty                 | Google OAuth client (login).  |
| `GOOGLE_CLIENT_SECRET` | empty                 | Google OAuth client (login).  |
| `PRIVACY_CONTROLLER_NAME`, `PRIVACY_CONTROLLER_TAX_ID`, `PRIVACY_CONTROLLER_ADDRESS`, `PRIVACY_CONTACT_EMAIL` | empty (name and email: bracketed placeholders) | Who the privacy policy and terms (`/privacy/`, `/terms/`) name as data controller. Set the name and email before going public; the tax ID and address are optional and are left off the pages when empty. |

## Deployment

See [docs/deployment.md](docs/deployment.md) (gunicorn + systemd behind nginx, HTTPS with certbot).
