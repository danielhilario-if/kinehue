from django.core.management.base import BaseCommand

from videos.worker import recover_interrupted


class Command(BaseCommand):
    help = "Marca como falha os jobs interrompidos por um reinício do servidor."

    def handle(self, *args, **opts):
        recover_interrupted()
