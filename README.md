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

## Configuration

| Variable               | Default               | Notes                         |
|------------------------|-----------------------|-------------------------------|
| `DJANGO_DEBUG`         | `1`                   | Set to `0` in production.     |
| `DJANGO_SECRET_KEY`    | dev key if debug on   | Required when debug is off.   |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated.              |

## Deployment

See [docs/deployment.md](docs/deployment.md) (gunicorn + systemd behind nginx, HTTPS with certbot).
