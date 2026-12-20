from django.conf import settings
from django.http import FileResponse, Http404
from django.urls import include, path, re_path


def spa(request, *_args, **_kwargs):
    """Entrega o index.html do React para qualquer rota que não seja da API."""
    index = settings.FRONTEND_DIST / "index.html"
    if not index.exists():
        raise Http404("Frontend não compilado. Rode `npm run build` em frontend/.")
    return FileResponse(open(index, "rb"), content_type="text/html")


urlpatterns = [
    path("api/", include("videos.urls")),
    re_path(r"^(?!api/|media/|static/|assets/).*$", spa),
]
