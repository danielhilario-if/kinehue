import os
import uuid
from pathlib import Path

from django.conf import settings
from django.db import models


def video_upload_to(instance, filename):
    return f"videos/{instance.id}/{filename}"


class Video(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True,
                              related_name="videos")
    file = models.FileField(upload_to=video_upload_to, max_length=500)
    original_name = models.CharField(max_length=300)
    project_name = models.CharField(max_length=200, blank=True, default="")
    width = models.IntegerField(default=0)
    height = models.IntegerField(default=0)
    fps = models.FloatField(default=0)
    frame_count = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def project(self):
        return self.project_name or os.path.splitext(self.original_name)[0]

    def to_dict(self):
        return {
            "id": str(self.id), "name": self.original_name, "project": self.project,
            "width": self.width, "height": self.height,
            "fps": self.fps, "frame_count": self.frame_count,
            "duration": self.frame_count / self.fps if self.fps else 0, "created_at": self.created_at.isoformat(),
        }


class Job(models.Model):
    class Status(models.TextChoices):
        QUEUED = "queued"
        RUNNING = "running"
        DONE = "done"
        FAILED = "failed"
        CANCELLED = "cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    video = models.ForeignKey(Video, on_delete=models.CASCADE, related_name="jobs")
    params = models.JSONField()
    output_name = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.QUEUED)
    progress = models.FloatField(default=0)
    cancel_requested = models.BooleanField(default=False)
    result = models.JSONField(null=True, blank=True)
    error = models.TextField(blank=True)
    output_dir = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def folder(self):
        """Pasta dos resultados. Calculada a partir da pasta de dados atual, e não do caminho gravado em
        output_dir, para os dados continuarem válidos ao trocar de Docker para o pacote pip (ou de pasta)."""
        return os.path.join(settings.MEDIA_ROOT, "jobs", str(self.id))

    def to_dict(self):
        return {
            "id": str(self.id), "video": str(self.video_id), "video_name": self.video.original_name,
            "output_name": self.output_name, "params": self.params, "status": self.status,
            "progress": self.progress, "result": self.result, "error": self.error,
            "created_at": self.created_at.isoformat(),
            "finished_at": self.finished_at.isoformat() if self.finished_at else None,
        }


class Profile(models.Model):
    """Aparência do usuário no header: iniciais, símbolo (emoji) ou foto."""
    KINDS = [("initials", "Iniciais"), ("emoji", "Símbolo"), ("image", "Foto")]
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    avatar_kind = models.CharField(max_length=10, choices=KINDS, default="initials")
    avatar_emoji = models.CharField(max_length=16, blank=True, default="")
    avatar_color = models.CharField(max_length=7, blank=True, default="")
    avatar_version = models.IntegerField(default=0)  # muda a cada foto nova (evita cache do navegador)
    institution = models.CharField(max_length=200, blank=True, default="")
    middle_name = models.CharField(max_length=150, blank=True, default="")

    @property
    def avatar_path(self):
        return Path(settings.MEDIA_ROOT) / "avatars" / f"{self.user_id}.jpg"
