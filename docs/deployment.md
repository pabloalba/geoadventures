# Deployment

Deploys GeoAdventures on a Debian/Ubuntu server: gunicorn run by systemd as your own user,
behind nginx with HTTPS from Let's Encrypt. Static files are served by the app itself
(whitenoise). Files uploaded by users are stored in `/srv/geoadventures/media`, outside your
home directory, and nginx serves them directly; nginx needs no access to your home directory.

HTTPS is not optional: geolocation, service workers and (later) Google login only work on
HTTPS origins.

Replace in every step:

- `geoadventures.example.com` with your domain. Its DNS A/AAAA record must point to the server.
- `<repo-url>` with the git repository URL.

Commands run on the server as your user. Those that change the system use `sudo`.

## 1. System packages

```sh
sudo apt update
sudo apt install nginx git certbot python3-certbot-nginx
```

## 2. Code

```sh
git clone <repo-url> ~/geoadventures
```

## 3. uv and Python dependencies

Skip the install if `uv` is already available. If the system Python is older than 3.12, uv
downloads a suitable one.

```sh
curl -LsSf https://astral.sh/uv/install.sh | sh
cd ~/geoadventures
uv sync --frozen
```

## 4. Environment file

```sh
cat > ~/geoadventures.env <<EOF
DJANGO_DEBUG=0
DJANGO_SECRET_KEY=$(python3 -c "import secrets; print(secrets.token_urlsafe(50))")
DJANGO_ALLOWED_HOSTS=geoadventures.example.com
GOOGLE_CLIENT_ID=<client id>
GOOGLE_CLIENT_SECRET=<client secret>
DJANGO_MEDIA_ROOT=/srv/geoadventures/media
PRIVACY_CONTROLLER_NAME=<full name or company name>
# Optional, shown publicly when set:
#PRIVACY_CONTROLLER_TAX_ID=<NIF/CIF>
#PRIVACY_CONTROLLER_ADDRESS=<postal address>
PRIVACY_CONTACT_EMAIL=<contact email>
EOF
chmod 600 ~/geoadventures.env
```

The Google values come from the OAuth client in Google Cloud Console (Google Auth Platform →
Clients). The `PRIVACY_*` values identify the data controller on the public privacy policy
(`/privacy/`), the URL to give Google on the OAuth consent screen. Its authorized redirect URIs must include
`https://geoadventures.example.com/accounts/google/login/callback/`.

## 5. Database, static files and admin user

`manage` is a shell helper that runs Django commands with the production environment:

```sh
manage() (
  set -a; . ~/geoadventures.env; set +a
  cd ~/geoadventures && .venv/bin/python manage.py "$@"
)
manage migrate
manage collectstatic --noinput
manage createsuperuser
```

Directory for the uploaded files, written by the app and read by nginx:

```sh
sudo mkdir -p /srv/geoadventures/media
sudo chown $USER: /srv/geoadventures/media
```

## 6. gunicorn service

```sh
sed "s/YOUR_USER/$USER/g" ~/geoadventures/deploy/geoadventures.service \
  | sudo tee /etc/systemd/system/geoadventures.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now geoadventures
curl -I -H "Host: geoadventures.example.com" http://127.0.0.1:8051/
```

The `curl` must return `200 OK`. If not, see `sudo journalctl -u geoadventures -n 50`.

## 7. nginx

```sh
sed "s/geoadventures.example.com/<your domain>/" ~/geoadventures/deploy/nginx.conf \
  | sudo tee /etc/nginx/sites-available/geoadventures > /dev/null
sudo ln -s /etc/nginx/sites-available/geoadventures /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

## 8. HTTPS

```sh
sudo certbot --nginx -d geoadventures.example.com
```

certbot adds the HTTPS server block, the redirect from HTTP, and automatic renewal.

## 9. Check

- `https://geoadventures.example.com/` shows the home page.
- `https://geoadventures.example.com/admin/` accepts the superuser from step 5.
- On Android Chrome, the menu offers *Install app*. On iOS Safari, *Share → Add to Home Screen*.

## Updating

```sh
cd ~/geoadventures
git pull
uv sync --frozen
manage migrate
manage collectstatic --noinput
sudo systemctl restart geoadventures
```

(`manage` is the helper from step 5; define it again in a new shell, or add it to `~/.bashrc`.)

## Backups

All data is in `~/geoadventures/db.sqlite3`. Copy it safely while the app runs with:

```sh
sqlite3 ~/geoadventures/db.sqlite3 ".backup '$HOME/geoadventures-backup.sqlite3'"
```

(Needs `sudo apt install sqlite3`.)
