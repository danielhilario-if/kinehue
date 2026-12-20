"""Cadastro, login e logout por sessão."""
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from django.conf import settings

from .account_views import profile_of, split_name, user_dict
from .models import Video

User = get_user_model()


@api_view(["GET"])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def me(request):
    get_token(request)
    if request.user.is_authenticated:
        return Response({"authenticated": True, "user": user_dict(request.user)})
    return Response({"authenticated": False, "has_users": User.objects.exists(), "smtp": bool(settings.EMAIL_HOST)})


@api_view(["POST"])
@permission_classes([AllowAny])
def register(request):
    username = str(request.data.get("username", "")).strip()
    email = str(request.data.get("email", "")).strip()
    first, middle, last = split_name(str(request.data.get("name", "")))
    first = " ".join(str(request.data.get("first_name", first)).split())
    middle = " ".join(str(request.data.get("middle_name", middle)).split())
    last = " ".join(str(request.data.get("last_name", last)).split())
    password = str(request.data.get("password", ""))
    if not username:
        return Response({"error": "Informe um nome de usuário."}, status=400)
    if User.objects.filter(username__iexact=username).exists():
        return Response({"error": "Esse nome de usuário já existe."}, status=400)
    if email and User.objects.filter(email__iexact=email).exists():
        return Response({"error": "Esse e-mail já está em uso por outra conta."}, status=400)
    user = User(username=username, email=email, first_name=first[:150], last_name=last[:150])
    try:
        validate_password(password, user)
    except ValidationError as exc:
        return Response({"error": " ".join(exc.messages)}, status=400)
    is_first = not User.objects.exists()
    user.set_password(password)
    user.save()
    if middle:
        p = profile_of(user)
        p.middle_name = middle[:150]
        p.save()
    if is_first:  # vídeos enviados antes do login passam a ser do primeiro usuário
        Video.objects.filter(owner__isnull=True).update(owner=user)
    login(request, user)
    return Response({"authenticated": True, "user": user_dict(user)}, status=201)


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    user = authenticate(request, username=request.data.get("username", ""),
                        password=request.data.get("password", ""))
    if user is None:
        return Response({"error": "Usuário ou senha incorretos."}, status=400)
    login(request, user)
    return Response({"authenticated": True, "user": user_dict(user)})


@api_view(["POST"])
def logout_view(request):
    logout(request)
    return Response({"authenticated": False})
