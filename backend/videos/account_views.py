"""Perfil do usuário (avatar, dados, senha) e redefinição de senha por e-mail."""
import logging

import cv2
import numpy as np
from django.conf import settings
from django.contrib.auth import get_user_model, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db.models import Q
from django.http import FileResponse, Http404
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import Profile

User = get_user_model()
log = logging.getLogger("kinehue")

AVATAR_MAX_BYTES = 5 * 1024 * 1024
AVATAR_SIZE = 256
HEX = "0123456789abcdefABCDEF"


def profile_of(user) -> Profile:
    return Profile.objects.get_or_create(user=user)[0]


def split_name(full: str) -> tuple[str, str, str]:
    """"Daniel Hilário da Silva" -> ("Daniel", "Hilário da", "Silva")."""
    parts = full.split()
    if not parts:
        return "", "", ""
    if len(parts) == 1:
        return parts[0], "", ""
    return parts[0], " ".join(parts[1:-1]), parts[-1]


def full_name(u, p) -> str:
    return " ".join(x for x in (u.first_name, p.middle_name, u.last_name) if x).strip()


def user_dict(u):
    p = profile_of(u)
    has_image = p.avatar_kind == "image" and p.avatar_path.exists()
    return {
        "id": u.id, "username": u.username, "email": u.email,
        "first_name": u.first_name, "middle_name": p.middle_name, "last_name": u.last_name,
        "name": full_name(u, p) or u.username, "institution": p.institution,
        "avatar": {
            "kind": p.avatar_kind if (p.avatar_kind != "image" or has_image) else "initials",
            "emoji": p.avatar_emoji, "color": p.avatar_color,
            "url": f"/api/auth/avatar/?v={p.avatar_version}" if has_image else None,
        },
        "date_joined": u.date_joined.isoformat(),
    }


@api_view(["GET", "PATCH"])
def profile(request):
    u, p = request.user, profile_of(request.user)
    if request.method == "PATCH":
        d = request.data
        if "name" in d:  # nome completo num campo só (compatibilidade): divide em três partes
            u.first_name, p.middle_name, u.last_name = (x[:150] for x in split_name(str(d["name"])))
        for key in ("first_name", "last_name"):
            if key in d:
                setattr(u, key, " ".join(str(d[key]).split())[:150])
        if "middle_name" in d:
            p.middle_name = " ".join(str(d["middle_name"]).split())[:150]
        if "email" in d:
            email = str(d["email"]).strip()
            if email:
                try:
                    validate_email(email)
                except ValidationError:
                    return Response({"error": "E-mail inválido."}, status=400)
                if User.objects.filter(email__iexact=email).exclude(pk=u.pk).exists():
                    return Response({"error": "Esse e-mail já está em uso por outra conta."}, status=400)
            u.email = email
        if "institution" in d:
            p.institution = str(d["institution"]).strip()[:200]
        if "avatar_kind" in d:
            kind = str(d["avatar_kind"])
            if kind not in {"initials", "emoji", "image"}:
                return Response({"error": "Tipo de avatar inválido."}, status=400)
            if kind == "image" and not p.avatar_path.exists():
                return Response({"error": "Envie uma foto primeiro."}, status=400)
            p.avatar_kind = kind
        if "avatar_emoji" in d:
            p.avatar_emoji = str(d["avatar_emoji"])[:16]
        if "avatar_color" in d:
            c = str(d["avatar_color"])
            if c and not (len(c) == 7 and c[0] == "#" and all(ch in HEX for ch in c[1:])):
                return Response({"error": "Cor inválida."}, status=400)
            p.avatar_color = c
        u.save()
        p.save()
    return Response({"user": user_dict(u)})


@api_view(["GET", "POST", "DELETE"])
@parser_classes([MultiPartParser])
def avatar(request):
    p = profile_of(request.user)
    if request.method == "GET":
        if not p.avatar_path.exists():
            raise Http404
        return FileResponse(open(p.avatar_path, "rb"), content_type="image/jpeg")
    if request.method == "DELETE":
        p.avatar_path.unlink(missing_ok=True)
        if p.avatar_kind == "image":
            p.avatar_kind = "initials"
        p.save()
        return Response({"user": user_dict(request.user)})
    f = request.FILES.get("file")
    if f is None:
        return Response({"error": "Nenhuma imagem enviada."}, status=400)
    if f.size > AVATAR_MAX_BYTES:
        return Response({"error": "Imagem muito grande (máximo 5 MB)."}, status=400)
    img = cv2.imdecode(np.frombuffer(f.read(), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return Response({"error": "Formato de imagem não reconhecido (use JPG, PNG ou WEBP)."}, status=400)
    # Recorte quadrado central e redimensiona; regravar em JPEG também descarta EXIF (ex.: GPS)
    h, w = img.shape[:2]
    s = min(h, w)
    img = img[(h - s) // 2:(h - s) // 2 + s, (w - s) // 2:(w - s) // 2 + s]
    img = cv2.resize(img, (AVATAR_SIZE, AVATAR_SIZE), interpolation=cv2.INTER_AREA)
    p.avatar_path.parent.mkdir(parents=True, exist_ok=True)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    p.avatar_path.write_bytes(buf.tobytes())
    p.avatar_kind = "image"
    p.avatar_version += 1
    p.save()
    return Response({"user": user_dict(request.user)})


@api_view(["POST"])
def change_password(request):
    u = request.user
    if not u.check_password(str(request.data.get("current", ""))):
        return Response({"error": "Senha atual incorreta."}, status=400)
    new = str(request.data.get("password", ""))
    try:
        validate_password(new, u)
    except ValidationError as exc:
        return Response({"error": " ".join(exc.messages)}, status=400)
    u.set_password(new)
    u.save()
    update_session_auth_hash(request, u)  # continua logado nesta sessão
    return Response({"ok": True})


def _base_url(request) -> str:
    return settings.KINEHUE_PUBLIC_URL or request.build_absolute_uri("/").rstrip("/")


SUBJECT = "KineHue: redefinição de senha / password reset"
BODY = """Olá, {name}.

Recebemos um pedido para redefinir a senha da sua conta "{username}" no KineHue.
Abra o link abaixo (vale por 1 hora) e escolha uma nova senha:

{link}

Se você não pediu, ignore este e-mail: sua senha continua a mesma.

---
Hello {name}, use the link above (valid for 1 hour) to choose a new KineHue password.
If you did not ask for it, just ignore this message.
"""


@api_view(["POST"])
@permission_classes([AllowAny])
def password_reset(request):
    """Envia o link de redefinição. A resposta é sempre a mesma, exista ou não a conta."""
    ident = str(request.data.get("identifier", "")).strip()
    if not ident:
        return Response({"error": "Informe seu usuário ou e-mail."}, status=400)
    smtp = bool(settings.EMAIL_HOST)
    for u in User.objects.filter(Q(username__iexact=ident) | Q(email__iexact=ident), is_active=True):
        uid = urlsafe_base64_encode(force_bytes(u.pk))
        token = default_token_generator.make_token(u)
        link = f"{_base_url(request)}/#reset/{uid}/{token}"
        if smtp and u.email:
            try:
                send_mail(SUBJECT, BODY.format(name=u.first_name or u.username, username=u.username, link=link),
                          settings.DEFAULT_FROM_EMAIL, [u.email])
            except Exception:  # noqa: BLE001 - registra e segue com a mesma resposta
                log.exception("Falha ao enviar e-mail de redefinição para %s", u.username)
        else:
            # Uso local sem SMTP: o link aparece no terminal (docker compose logs)
            print(f"\n[KineHue] Link para redefinir a senha de '{u.username}' (vale 1 hora):\n{link}\n", flush=True)
    return Response({"ok": True, "smtp": smtp})


def _user_from_uid(uid):
    try:
        return User.objects.get(pk=force_str(urlsafe_base64_decode(uid)))
    except (User.DoesNotExist, ValueError, TypeError, OverflowError):
        return None


@api_view(["POST"])
@permission_classes([AllowAny])
def password_reset_confirm(request):
    u = _user_from_uid(str(request.data.get("uid", "")))
    token = str(request.data.get("token", ""))
    if u is None or not default_token_generator.check_token(u, token):
        return Response({"error": "Link inválido ou expirado. Peça um novo."}, status=400)
    new = str(request.data.get("password", ""))
    try:
        validate_password(new, u)
    except ValidationError as exc:
        return Response({"error": " ".join(exc.messages)}, status=400)
    u.set_password(new)
    u.save()  # o token deixa de valer porque a senha mudou
    return Response({"ok": True})
