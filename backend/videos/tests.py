import math
import os
import tempfile
from unittest import mock

import cv2
import numpy as np
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from . import worker
from django.contrib.auth.models import User
from kinehue import probe

from .models import Job

TMP = tempfile.mkdtemp()


def make_video(path, n=60):
    out = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), 60, (320, 240))
    for i in range(n):
        f = np.full((240, 320, 3), 200, np.uint8)
        a = math.radians(20 * math.sin(i / 8))
        cv2.circle(f, (100, 120), 7, (255, 0, 0), -1)
        cv2.circle(f, (int(100 + 60 * math.cos(a)), int(120 - 60 * math.sin(a))), 7, (255, 0, 0), -1)
        out.write(f)
    out.release()
    return open(path, "rb").read()


AREA = {"name": "Punho", "roi": [20, 20, 220, 200], "h_min": 99, "h_max": 121, "s_min": 80,
        "v_min": 100, "radius": 10, "color": "#ff0000"}


@override_settings(MEDIA_ROOT=TMP)
class ApiTests(TestCase):
    def setUp(self):
        r = self.client.post("/api/auth/register/", {"username": "daniel", "password": "Marcador#2026"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 201, r.content)

    def upload(self):
        data = make_video(f"{TMP}/src.mp4")
        r = self.client.post("/api/videos/", {"file": SimpleUploadedFile("V001.mp4", data, "video/mp4")})
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()

    def test_upload_and_info(self):
        v = self.upload()
        self.assertEqual((v["width"], v["height"], v["frame_count"]), (320, 240, 60))
        self.assertEqual(len(self.client.get("/api/videos/").json()), 1)

    def test_rejects_bad_files(self):
        r = self.client.post("/api/videos/", {"file": SimpleUploadedFile("x.txt", b"oi")})
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/videos/", {"file": SimpleUploadedFile("x.mp4", b"nao e video")})
        self.assertEqual(r.status_code, 400)

    def test_frame_and_preview(self):
        v = self.upload()
        r = self.client.get(f"/api/videos/{v['id']}/frames/5.jpg")
        self.assertEqual(r["Content-Type"], "image/jpeg")
        r = self.client.post(f"/api/videos/{v['id']}/preview/", {"frame": 0, "area": AREA},
                             content_type="application/json")
        self.assertEqual(r.json()["count"], 2)
        self.assertTrue(r.json()["image"].startswith("data:image/jpeg;base64,"))
        r = self.client.post(f"/api/videos/{v['id']}/preview/", {"frame": 0, "area": {**AREA, "h_max": 999}},
                             content_type="application/json")
        self.assertEqual(r.status_code, 400)

    def test_job_end_to_end(self):
        v = self.upload()
        with mock.patch.object(worker, "submit", side_effect=worker.run_job):
            r = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA]},
                                 content_type="application/json")
        self.assertEqual(r.status_code, 201, r.content)
        job = self.client.get(f"/api/jobs/{r.json()['id']}/").json()
        self.assertEqual(job["status"], "done", job["error"])
        self.assertEqual(job["result"]["detected"], {"Punho": 60})
        for kind in ("video", "csv", "params"):
            d = self.client.get(f"/api/jobs/{job['id']}/download/{kind}/")
            self.assertEqual(d.status_code, 200, kind)
            self.assertIn("V001_marcado", d["Content-Disposition"])
        self.assertEqual(self.client.get(f"/api/jobs/{job['id']}/download/xxx/").status_code, 404)

    def test_job_validation(self):
        v = self.upload()
        r = self.client.post("/api/jobs/", {"video": v["id"], "areas": []}, content_type="application/json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA, AREA]},
                             content_type="application/json")
        self.assertEqual(r.status_code, 400)

    def test_cancel_before_start(self):
        v = self.upload()
        with mock.patch.object(worker, "submit"):
            job = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA]},
                                   content_type="application/json").json()
        self.client.post(f"/api/jobs/{job['id']}/cancel/")
        worker.run_job(job["id"])
        self.assertEqual(Job.objects.get(pk=job["id"]).status, "cancelled")

    def test_delete_job_and_redo(self):
        v = self.upload()
        with mock.patch.object(worker, "submit", side_effect=worker.run_job):
            j1 = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA]},
                                  content_type="application/json").json()
        out_dir = Job.objects.get(pk=j1["id"]).output_dir
        self.assertTrue(os.path.isdir(out_dir))
        self.assertEqual(self.client.delete(f"/api/jobs/{j1['id']}/").status_code, 204)
        self.assertFalse(os.path.exists(out_dir))
        self.assertEqual(self.client.get(f"/api/jobs/{j1['id']}/").status_code, 404)
        with mock.patch.object(worker, "submit", side_effect=worker.run_job):
            j2 = self.client.post("/api/jobs/", {"video": v["id"], "areas": [{**AREA, "radius": 20}]},
                                  content_type="application/json").json()
        self.assertEqual(self.client.get(f"/api/jobs/{j2['id']}/").json()["status"], "done")

    def test_delete_job_while_queued(self):
        v = self.upload()
        with mock.patch.object(worker, "submit"):
            j = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA]},
                                 content_type="application/json").json()
        self.assertEqual(self.client.delete(f"/api/jobs/{j['id']}/").status_code, 204)
        worker.run_job(j["id"])  # a thread encontra o job excluído e sai sem erro
        self.assertFalse(Job.objects.filter(pk=j["id"]).exists())

    def test_delete_video(self):
        v = self.upload()
        self.assertEqual(self.client.delete(f"/api/videos/{v['id']}/").status_code, 204)
        self.assertEqual(self.client.get(f"/api/videos/{v['id']}/").status_code, 404)


@override_settings(MEDIA_ROOT=TMP)
class AuthTests(TestCase):
    def register(self, client, username):
        return client.post("/api/auth/register/", {"username": username, "password": "Marcador#2026"},
                           content_type="application/json")

    def test_requires_login(self):
        self.assertEqual(self.client.get("/api/videos/").status_code, 403)
        me = self.client.get("/api/auth/me/").json()
        self.assertEqual(me, {"authenticated": False, "has_users": False, "smtp": False})

    def test_register_login_logout(self):
        self.assertEqual(self.register(self.client, "ana").status_code, 201)
        self.assertEqual(self.register(self.client, "ANA").status_code, 400)
        r = self.client.post("/api/auth/register/", {"username": "b", "password": "123"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 400)
        self.client.post("/api/auth/logout/")
        self.assertFalse(self.client.get("/api/auth/me/").json()["authenticated"])
        r = self.client.post("/api/auth/login/", {"username": "ana", "password": "errada"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/auth/login/", {"username": "ana", "password": "Marcador#2026"},
                             content_type="application/json")
        self.assertEqual(r.json()["user"]["username"], "ana")

    def test_users_only_see_own_videos_and_custom_output_name(self):
        from django.test import Client
        self.register(self.client, "ana")
        data = make_video(f"{TMP}/src2.mp4", n=10)
        v = self.client.post("/api/videos/", {"file": SimpleUploadedFile("V002.mp4", data)}).json()
        with mock.patch.object(worker, "submit", side_effect=worker.run_job):
            job = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA],
                                                  "output_name": "Voluntário 02/flexão.mov"},
                                   content_type="application/json").json()
        self.assertEqual(job["output_name"], "flexão")
        d = self.client.get(f"/api/jobs/{job['id']}/download/video/")
        self.assertIn("flex", d["Content-Disposition"])
        other = Client()
        self.register(other, "bruno")
        self.assertEqual(other.get("/api/videos/").json(), [])
        self.assertEqual(other.get(f"/api/videos/{v['id']}/").status_code, 404)
        self.assertEqual(other.get(f"/api/jobs/{job['id']}/download/video/").status_code, 404)

    def test_first_user_claims_existing_videos(self):
        from .models import Video
        Video.objects.create(original_name="antigo.mp4", file="videos/x/antigo.mp4")
        self.register(self.client, "ana")
        self.assertEqual(len(self.client.get("/api/videos/").json()), 1)

    def test_csrf_enforced(self):
        from django.test import Client
        c = Client(enforce_csrf_checks=True)
        c.get("/api/auth/me/")
        token = c.cookies["csrftoken"].value
        r = c.post("/api/auth/register/", {"username": "x1", "password": "Marcador#2026"},
                   content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(c.post("/api/auth/logout/").status_code, 403)
        token = c.cookies["csrftoken"].value
        self.assertEqual(c.post("/api/auth/logout/", HTTP_X_CSRFTOKEN=token).status_code, 200)


@override_settings(MEDIA_ROOT=TMP, EMAIL_HOST="")
class AccountTests(TestCase):
    def setUp(self):
        r = self.client.post("/api/auth/register/", {"username": "ana", "password": "Marcador#2026",
                                                     "name": "Ana", "email": "ana@ex.org"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 201, r.content)

    def patch(self, data):
        return self.client.patch("/api/auth/profile/", data, content_type="application/json")

    def test_profile_update_and_avatar_options(self):
        r = self.patch({"name": "Ana Souza", "email": "ana.souza@ex.org", "institution": "UFU",
                        "avatar_kind": "emoji", "avatar_emoji": "🦾", "avatar_color": "#3b82f6"})
        self.assertEqual(r.status_code, 200, r.content)
        u = self.client.get("/api/auth/me/").json()["user"]
        self.assertEqual((u["first_name"], u["last_name"], u["email"], u["institution"]), ("Ana", "Souza", "ana.souza@ex.org", "UFU"))
        self.assertEqual(u["avatar"], {"kind": "emoji", "emoji": "🦾", "color": "#3b82f6", "url": None})
        self.assertEqual(self.patch({"email": "nao-e-email"}).status_code, 400)
        self.assertEqual(self.patch({"avatar_color": "red"}).status_code, 400)
        self.assertEqual(self.patch({"avatar_kind": "image"}).status_code, 400)  # sem foto ainda

    def test_avatar_upload_crops_and_serves(self):
        img = np.zeros((300, 500, 3), np.uint8)
        ok, buf = cv2.imencode(".png", img)
        r = self.client.post("/api/auth/avatar/", {"file": SimpleUploadedFile("eu.png", buf.tobytes(), "image/png")})
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["user"]["avatar"]["kind"], "image")
        g = self.client.get("/api/auth/avatar/")
        got = cv2.imdecode(np.frombuffer(b"".join(g.streaming_content), np.uint8), cv2.IMREAD_COLOR)
        self.assertEqual(got.shape[:2], (256, 256))
        bad = self.client.post("/api/auth/avatar/", {"file": SimpleUploadedFile("x.png", b"nada")})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(self.client.delete("/api/auth/avatar/").json()["user"]["avatar"]["kind"], "initials")

    def test_change_password_keeps_session(self):
        r = self.client.post("/api/auth/password/", {"current": "errada", "password": "Outra#Senha1"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/auth/password/", {"current": "Marcador#2026", "password": "Outra#Senha1"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(self.client.get("/api/auth/me/").json()["authenticated"])
        self.client.post("/api/auth/logout/")
        r = self.client.post("/api/auth/login/", {"username": "ana", "password": "Outra#Senha1"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 200)

    def test_password_reset_flow(self):
        self.client.post("/api/auth/logout/")
        with mock.patch("builtins.print") as printed:
            r = self.client.post("/api/auth/password-reset/", {"identifier": "ANA@ex.org"},
                                 content_type="application/json")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.json()["smtp"])
        link = printed.call_args[0][0].strip().splitlines()[-1]
        uid, token = link.split("#reset/")[1].split("/")
        # Conta inexistente: mesma resposta, nada impresso
        with mock.patch("builtins.print") as none:
            r2 = self.client.post("/api/auth/password-reset/", {"identifier": "ninguem"},
                                  content_type="application/json")
        self.assertEqual(r2.json(), r.json())
        none.assert_not_called()
        bad = self.client.post("/api/auth/password-reset/confirm/", {"uid": uid, "token": "x", "password": "Nova#Senha9"},
                               content_type="application/json")
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post("/api/auth/password-reset/confirm/", {"uid": uid, "token": token, "password": "Nova#Senha9"},
                              content_type="application/json")
        self.assertEqual(ok.status_code, 200, ok.content)
        again = self.client.post("/api/auth/password-reset/confirm/", {"uid": uid, "token": token, "password": "Mais#Uma99"},
                                 content_type="application/json")
        self.assertEqual(again.status_code, 400)  # link usado não vale de novo
        r = self.client.post("/api/auth/login/", {"username": "ana", "password": "Nova#Senha9"},
                             content_type="application/json")
        self.assertEqual(r.status_code, 200)

    @override_settings(EMAIL_HOST="smtp.exemplo.org", EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_password_reset_sends_email_when_smtp(self):
        from django.core import mail
        self.client.post("/api/auth/password-reset/", {"identifier": "ana"}, content_type="application/json")
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["ana@ex.org"])
        self.assertIn("#reset/", mail.outbox[0].body)


@override_settings(MEDIA_ROOT=TMP)
class NameTests(TestCase):
    def test_register_splits_name_and_profile_edits_parts(self):
        r = self.client.post("/api/auth/register/", {"username": "dh", "password": "Marcador#2026",
                                                     "name": "Daniel Hilário da Silva"}, content_type="application/json")
        u = r.json()["user"]
        self.assertEqual((u["first_name"], u["middle_name"], u["last_name"]), ("Daniel", "Hilário da", "Silva"))
        self.assertEqual(u["name"], "Daniel Hilário da Silva")
        r = self.client.patch("/api/auth/profile/", {"first_name": " Daniel ", "middle_name": "", "last_name": "Hilário da Silva"},
                              content_type="application/json")
        u = r.json()["user"]
        self.assertEqual((u["first_name"], u["middle_name"], u["last_name"], u["name"]),
                         ("Daniel", "", "Hilário da Silva", "Daniel Hilário da Silva"))

    def test_register_with_separate_fields(self):
        r = self.client.post("/api/auth/register/", {"username": "ana", "password": "Marcador#2026",
                                                     "first_name": "Ana", "last_name": "Souza"}, content_type="application/json")
        self.assertEqual(r.json()["user"]["name"], "Ana Souza")


@override_settings(MEDIA_ROOT=TMP)
class DownloadNameTests(TestCase):
    setUp = ApiTests.setUp
    upload = ApiTests.upload

    def test_download_with_chosen_name(self):
        v = self.upload()
        r = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA], "output_name": "proc"},
                             content_type="application/json")
        jid = r.json()["id"]
        worker.run_job(jid)
        r = self.client.get(f"/api/jobs/{jid}/download/video/?name=Voluntario 01 final.mp4")
        self.assertIn('filename="Voluntario 01 final.mp4"', r["Content-Disposition"])
        r = self.client.get(f"/api/jobs/{jid}/download/csv/?name=../../etc/passwd")
        self.assertIn('filename="passwd.csv"', r["Content-Disposition"])
        r = self.client.get(f"/api/jobs/{jid}/download/video/")
        self.assertIn('filename="proc.mp4"', r["Content-Disposition"])

    def test_play_processed_video(self):
        v = self.upload()
        jid = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA], "output_name": "proc"},
                               content_type="application/json").json()["id"]
        worker.run_job(jid)
        r = self.client.get(f"/api/jobs/{jid}/play/", HTTP_RANGE="bytes=0-9")
        self.assertEqual(r.status_code, 206)
        self.assertEqual(r["Content-Type"], "video/mp4")
        self.assertNotIn("attachment", r.get("Content-Disposition", ""))
        r = self.client.get(f"/api/jobs/{jid}/play/?light=1")
        self.assertEqual(r.status_code, 200)
        path = f"{TMP}/light.mp4"
        with open(path, "wb") as fh:
            fh.write(b"".join(r.streaming_content))
        self.assertGreater(probe(path).frame_count, 0)
        other = User.objects.create_user("outro2", password="x")
        self.client.force_login(other)
        self.assertEqual(self.client.get(f"/api/jobs/{jid}/play/").status_code, 404)


@override_settings(MEDIA_ROOT=TMP)
class ProjectTests(TestCase):
    setUp = ApiTests.setUp

    def test_project_name_on_upload_rename_and_default_output(self):
        data = make_video(f"{TMP}/p.mp4", n=10)
        r = self.client.post("/api/videos/", {"file": SimpleUploadedFile("video_teste.mp4", data, "video/mp4"),
                                              "project": "  Voluntário 02   punho "})
        v = r.json()
        self.assertEqual(v["project"], "Voluntário 02 punho")
        r = self.client.patch(f"/api/videos/{v['id']}/", {"project": "Projeto 13"}, content_type="application/json")
        self.assertEqual(r.json()["project"], "Projeto 13")
        with mock.patch.object(worker, "submit"):
            job = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA]}, content_type="application/json").json()
        self.assertEqual(job["output_name"], "Projeto 13_marcado")
        # sem nome de projeto: usa o nome do arquivo
        r = self.client.post("/api/videos/", {"file": SimpleUploadedFile("V2.mp4", data, "video/mp4")})
        self.assertEqual(r.json()["project"], "V2")


class PlaybackTests(TestCase):
    setUp = ApiTests.setUp
    upload = ApiTests.upload

    def test_original_file_supports_range(self):
        v = self.upload()
        full = b"".join(self.client.get(f"/api/videos/{v['id']}/file/").streaming_content)
        r = self.client.get(f"/api/videos/{v['id']}/file/", HTTP_RANGE="bytes=10-19")
        self.assertEqual(r.status_code, 206)
        self.assertEqual(r["Content-Range"], f"bytes 10-19/{len(full)}")
        self.assertEqual(b"".join(r.streaming_content), full[10:20])
        r = self.client.get(f"/api/videos/{v['id']}/file/", HTTP_RANGE=f"bytes={len(full)}-")
        self.assertEqual(r.status_code, 416)

    def test_playback_copy_is_h264(self):
        v = self.upload()
        r = self.client.get(f"/api/videos/{v['id']}/playback.mp4")
        self.assertEqual(r.status_code, 200)
        path = f"{TMP}/pb.mp4"
        with open(path, "wb") as fh:
            fh.write(b"".join(r.streaming_content))
        self.assertEqual(probe(path).frame_count > 0, True)
        other = User.objects.create_user("outro", password="x")
        self.client.force_login(other)
        self.assertEqual(self.client.get(f"/api/videos/{v['id']}/file/").status_code, 404)


class CalibrateTests(TestCase):
    setUp = ApiTests.setUp
    upload = ApiTests.upload

    def test_calibrate_endpoint(self):
        v = self.upload()
        area = dict(AREA)
        r = self.client.post(f"/api/videos/{v['id']}/calibrate/",
                             {"frame": 0, "area": area, "point": [area["roi"][0] + area["roi"][2] / 2,
                                                                   area["roi"][1] + area["roi"][3] / 2]},
                             content_type="application/json")
        self.assertEqual(r.status_code, 200, r.content)
        d = r.json()
        self.assertGreater(d["frames"], 0)
        self.assertIn("h_min", d["area"])
        r = self.client.post(f"/api/videos/{v['id']}/calibrate/", {"area": area}, content_type="application/json")
        self.assertEqual(r.status_code, 400)


class OrphanTests(TestCase):
    setUp = ApiTests.setUp
    upload = ApiTests.upload

    def test_running_job_unknown_to_server_is_marked_failed(self):
        v = self.upload()
        with mock.patch.object(worker, "submit"):
            j = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA]}, content_type="application/json").json()
        Job.objects.filter(pk=j["id"]).update(status=Job.Status.RUNNING, progress=0.18)
        jobs = self.client.get("/api/jobs/").json()
        self.assertEqual(jobs[0]["status"], "failed")
        self.assertIn("reiniciou", jobs[0]["error"])


@override_settings(MEDIA_ROOT=TMP)
class ExampleTests(TestCase):
    setUp = ApiTests.setUp

    def test_list_and_open_example(self):
        items = self.client.get("/api/examples/").json()
        self.assertGreaterEqual(len(items), 2)
        ids = [e["id"] for e in items]
        self.assertIn("pe-marcadores-azuis", ids)
        self.assertTrue(all(e["license"] and e["areas"] for e in items))
        self.assertEqual(self.client.get(items[0]["thumb"]).status_code, 200)
        r = self.client.post("/api/examples/pe-marcadores-azuis/open/")
        self.assertEqual(r.status_code, 201, r.content)
        d = r.json()
        self.assertEqual(d["video"]["width"], 320)
        self.assertGreater(d["video"]["frame_count"], 100)
        self.assertIn("pé", d["video"]["project"])
        self.assertEqual(self.client.post("/api/examples/nao-existe/open/").status_code, 404)


@override_settings(MEDIA_ROOT=TMP)
class AngleTests(TestCase):
    setUp = ApiTests.setUp
    upload = ApiTests.upload

    def _job(self):
        v = self.upload()
        jid = self.client.post("/api/jobs/", {"video": v["id"], "areas": [AREA], "output_name": "proc"},
                               content_type="application/json").json()["id"]
        worker.run_job(jid)
        return jid

    def test_angle_flow(self):
        jid = self._job()
        d = self.client.get(f"/api/jobs/{jid}/detections/").json()
        self.assertEqual(d["frames"], 60)
        self.assertEqual(len(d["areas"]["Punho"][0]), 2)
        body = {"name": "Punho direito", "mode": "deviation", "points": [
            {"kind": "fixed", "x": 40, "y": 120},
            {"kind": "marker", "area": "Punho", "x": 100, "y": 120, "frame": 0},
            {"kind": "marker", "area": "Punho", "x": 160, "y": 120, "frame": 0}]}
        r = self.client.post(f"/api/jobs/{jid}/angles/", body, content_type="application/json")
        self.assertEqual(r.status_code, 201, r.content)
        a = r.json()
        self.assertEqual(a["slug"], "punho-direito")
        self.assertEqual(a["summary"]["coverage"], 1.0)
        self.assertAlmostEqual(max(abs(a["summary"]["min"]), abs(a["summary"]["max"])), 20, delta=2.5)
        self.assertLess(a["summary"]["min"], -10)   # com sinal: os dois sentidos aparecem
        self.assertEqual(len(a["series"]), 60)
        lst = self.client.get(f"/api/jobs/{jid}/angles/").json()
        self.assertEqual([x["name"] for x in lst], ["Punho direito"])
        self.assertNotIn("series", lst[0])
        r = self.client.get(f"/api/jobs/{jid}/angles/punho-direito/download/csv/")
        self.assertIn("proc_angulo_Punho direito.csv", r["Content-Disposition"])
        self.assertTrue(b"".join(r.streaming_content).startswith(b"frame,tempo_s,angulo_graus"))
        r.close()
        r = self.client.post(f"/api/jobs/{jid}/angles/punho-direito/render/")
        self.assertEqual(r.status_code, 202)
        st = self.client.get(f"/api/jobs/{jid}/angles/punho-direito/").json()["render"]
        self.assertEqual(st["status"], "done", st)
        r = self.client.get(f"/api/jobs/{jid}/angles/punho-direito/download/video/")
        self.assertEqual(r.status_code, 200)
        r.close()  # no Windows, arquivo aberto não pode ser apagado
        self.assertEqual(self.client.delete(f"/api/jobs/{jid}/angles/punho-direito/").status_code, 204)
        self.assertEqual(self.client.get(f"/api/jobs/{jid}/angles/").json(), [])

    def test_angle_kinds_and_all_together(self):
        jid = self._job()
        m = lambda x: {"kind": "marker", "area": "Punho", "x": x, "y": 120, "frame": 0}  # noqa: E731
        f = lambda x, y: {"kind": "fixed", "x": x, "y": y}  # noqa: E731
        url = f"/api/jobs/{jid}/angles/"
        r = self.client.post(url, {"name": "Retas", "kind": "lines", "mode": "signed",
                                   "points": [f(40, 120), m(100), m(100), m(160)]}, content_type="application/json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["kind"], "lines")
        r = self.client.post(url, {"name": "Segmento", "kind": "segment", "mode": "vertical",
                                   "points": [m(100), m(160)]}, content_type="application/json")
        self.assertEqual(r.status_code, 201, r.content)
        seg = r.json()
        self.assertEqual(seg["summary"]["coverage"], 1.0)
        self.assertTrue(all(abs(a) > 45 for a in seg["series"]))   # quase horizontal: longe da vertical
        bad = {"name": "X", "kind": "segment", "mode": "internal", "points": [m(100), m(160)]}
        self.assertEqual(self.client.post(url, bad, content_type="application/json").status_code, 400)
        bad = {"name": "X", "kind": "lines", "mode": "signed", "points": [m(100), m(160)]}
        self.assertEqual(self.client.post(url, bad, content_type="application/json").status_code, 400)
        lst = self.client.get(url + "?series=1").json()
        self.assertEqual([a["name"] for a in lst], ["Retas", "Segmento"])
        self.assertEqual(len(lst[0]["series"]), 60)
        self.assertNotIn("tracks", lst[0])
        r = self.client.get(url + "_todos/download/csv/")
        self.assertEqual(r.status_code, 200)
        head = b"".join(r.streaming_content).decode().splitlines()[0]
        r.close()
        self.assertEqual(head, "frame,tempo_s,Retas (graus),Segmento (graus)")
        self.assertEqual(self.client.post(url + "_todos/render/").status_code, 202)
        self.assertEqual(self.client.get(url + "_todos/").json()["render"]["status"], "done")
        r = self.client.get(url + "_todos/download/video/")
        self.assertEqual(r.status_code, 200)
        r.close()  # no Windows, arquivo aberto não pode ser apagado
        # mudar um ângulo invalida o vídeo com todos juntos; excluir de verdade apaga os arquivos
        self.assertEqual(self.client.delete(url + "retas/").status_code, 204)
        self.assertEqual(self.client.get(url + "_todos/").json()["render"]["status"], "none")
        self.assertEqual(self.client.delete(url + "retas/").status_code, 404)
        self.assertEqual([a["name"] for a in self.client.get(url).json()], ["Segmento"])

    def test_angle_errors_and_ownership(self):
        jid = self._job()
        bad = {"name": "X", "points": [{"kind": "fixed", "x": 0, "y": 0}]}
        self.assertEqual(self.client.post(f"/api/jobs/{jid}/angles/", bad, content_type="application/json").status_code, 400)
        bad = {"name": "", "points": []}
        self.assertEqual(self.client.post(f"/api/jobs/{jid}/angles/", bad, content_type="application/json").status_code, 400)
        bad = {"name": "X", "points": [{"kind": "marker", "area": "Nada", "x": 0, "y": 0}] * 3}
        self.assertEqual(self.client.post(f"/api/jobs/{jid}/angles/", bad, content_type="application/json").status_code, 400)
        self.assertEqual(self.client.get(f"/api/jobs/{jid}/angles/nada/").status_code, 404)
        self.client.post("/api/auth/logout/")
        self.client.post("/api/auth/register/", {"username": "outra", "password": "Marcador#2026"},
                         content_type="application/json")
        self.assertEqual(self.client.get(f"/api/jobs/{jid}/detections/").status_code, 404)
