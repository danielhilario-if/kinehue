"""Configuração do KineHue (uso local por padrão).

Variáveis de ambiente:
  KINEHUE_DATA_DIR   pasta de dados (vídeos, resultados, banco) - padrão ./data
  DJANGO_SECRET_KEY     obrigatória fora do modo local
  DJANGO_DEBUG          "1" para depuração
  DJANGO_ALLOWED_HOSTS  lista separada por vírgulas (padrão localhost,127.0.0.1)
  KINEHUE_EMAIL_HOST, _PORT, _USER, _PASSWORD, _TLS, _FROM   SMTP para "esqueci minha senha"
  KINEHUE_PUBLIC_URL endereço base dos links enviados por e-mail
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("KINEHUE_DATA_DIR", BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)



def _local_secret_key() -> str:
    """Chave gerada uma vez por instalação e guardada na pasta de dados.

    Assina sessões e links de redefinição de senha, por isso não pode ser um valor fixo no código.
    """
    f = DATA_DIR / ".secret_key"
    if not f.exists():
        import secrets
        f.write_text(secrets.token_urlsafe(50))
        f.chmod(0o600)
    return f.read_text().strip()


SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or _local_secret_key()
DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
ALLOWED_HOSTS = [h.strip() for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.staticfiles",
    "rest_framework",
    "videos",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [{
    "BACKEND": "django.template.backends.django.DjangoTemplates",
    "DIRS": [],
    "APP_DIRS": True,
    "OPTIONS": {"context_processors": []},
}]
WSGI_APPLICATION = "config.wsgi.application"

# Banco: kinehue.sqlite3 (instalações antigas, do tempo do nome MarkerTool, continuam com markertool.sqlite3)
_DB = DATA_DIR / "kinehue.sqlite3"
if not _DB.exists() and (DATA_DIR / "markertool.sqlite3").exists():
    _DB = DATA_DIR / "markertool.sqlite3"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": _DB}}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True

MEDIA_ROOT = DATA_DIR / "media"
MEDIA_URL = "/media/"

# Frontend React compilado (npm run build gera backend/webui) servido pelo próprio Django
FRONTEND_DIST = Path(os.environ.get("KINEHUE_FRONTEND_DIST", BASE_DIR / "webui"))
STATIC_URL = "/static/"
STATIC_ROOT = DATA_DIR / "staticfiles"
STATIC_ROOT.mkdir(parents=True, exist_ok=True)
WHITENOISE_ROOT = FRONTEND_DIST if FRONTEND_DIST.exists() else None
WHITENOISE_INDEX_FILE = True
WHITENOISE_AUTOREFRESH = DEBUG
# index.html e imagens da Ajuda sem cache (uma versão nova aparece no próximo recarregar);
# os arquivos de /assets/ têm hash no nome e podem ficar em cache para sempre.
WHITENOISE_MAX_AGE = 0
WHITENOISE_IMMUTABLE_FILE_TEST = r"/assets/[^/]+-[0-9A-Za-z_-]{8}\.(js|css)$"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}

# Vídeos grandes (4K): o arquivo vai para disco, não para a memória
FILE_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024

# Login por sessão (cookie). O frontend lê o csrftoken e envia no cabeçalho X-CSRFToken.
SESSION_COOKIE_AGE = 60 * 60 * 24 * 14
CSRF_COOKIE_HTTPONLY = False
CSRF_TRUSTED_ORIGINS = [o for o in os.environ.get(
    "DJANGO_CSRF_TRUSTED_ORIGINS", "http://127.0.0.1:8765,http://localhost:8765,http://localhost:5173,http://127.0.0.1:8000"
).split(",") if o]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# E-mail (redefinição de senha). Sem KINEHUE_EMAIL_HOST, o e-mail não é enviado:
# o link aparece no terminal (docker compose logs), o que basta para uso local.
EMAIL_HOST = os.environ.get("KINEHUE_EMAIL_HOST", "")
if EMAIL_HOST:
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_PORT = int(os.environ.get("KINEHUE_EMAIL_PORT", "587"))
    EMAIL_HOST_USER = os.environ.get("KINEHUE_EMAIL_USER", "")
    EMAIL_HOST_PASSWORD = os.environ.get("KINEHUE_EMAIL_PASSWORD", "")
    EMAIL_USE_TLS = os.environ.get("KINEHUE_EMAIL_TLS", "1") == "1"
    EMAIL_USE_SSL = os.environ.get("KINEHUE_EMAIL_SSL", "0") == "1"
    EMAIL_TIMEOUT = 20
else:
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
DEFAULT_FROM_EMAIL = os.environ.get("KINEHUE_EMAIL_FROM", EMAIL_HOST_USER if EMAIL_HOST else "kinehue@localhost")
PASSWORD_RESET_TIMEOUT = 60 * 60  # link vale 1 hora
# Endereço usado nos links enviados por e-mail (padrão: o endereço pelo qual o app foi aberto)
KINEHUE_PUBLIC_URL = os.environ.get("KINEHUE_PUBLIC_URL", "").rstrip("/")
