import base64
from unittest import mock

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient

from apps.academy import services, validators, video
from apps.academy.models import Course, CourseEnrollment, Lesson, Section
from apps.accounts.models import User
from apps.payments import gateway
from apps.payments.models import Payment, SaleType, Transfer
from apps.payments.tests.test_checkout_webhook import PaymentsBase, fake_session

START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
PDF_BYTES = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"

_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_PEM = _KEY.private_bytes(
    serialization.Encoding.PEM,
    serialization.PrivateFormat.PKCS8,
    serialization.NoEncryption(),
)
VIDEO_SETTINGS = {
    "CLOUDFLARE_STREAM_KEY_ID": "key123",
    "CLOUDFLARE_STREAM_SIGNING_KEY": base64.b64encode(_PEM).decode(),
    "CLOUDFLARE_STREAM_CUSTOMER_CODE": "abc",
}


def pdf(name="cours.pdf", content=PDF_BYTES):
    return SimpleUploadedFile(name, content, content_type="application/pdf")


class FenValidatorTests(SimpleTestCase):
    def test_start_position_is_valid(self):
        validators.validate_fen(START)
        validators.validate_fen_positions([{"fen": START, "comment": "Position initiale"}])

    def test_invalid_positions(self):
        bad = [
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1",  # 7 rangées
            "rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",  # 9 cases
            "rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",  # pas de roi noir
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1",  # trait inconnu
        ]
        for fen in bad:
            with self.subTest(fen=fen), self.assertRaises(ValidationError):
                validators.validate_fen(fen)
        with self.assertRaises(ValidationError):
            validators.validate_fen_positions([{"fen": START, "script": "x"}])

    def test_pdf_magic_bytes(self):
        validators.validate_pdf(pdf())
        with self.assertRaises(ValidationError):
            validators.validate_pdf(pdf("faux.pdf", b"<html>pas un pdf</html>"))


class AcademyBase(PaymentsBase):
    def setUp(self):
        super().setUp()
        self.coach = User.objects.create_user(
            "coach@test.fr", "Motdepasse123!", role=User.Role.COACH, first_name="Magnus"
        )
        self.course = Course.objects.create(
            coach=self.coach,
            venue=self.venue,
            title="Les finales de tours",
            price_cents=2000,
            status=Course.Status.PUBLISHED,
        )
        section = Section.objects.create(course=self.course, title="Bases")
        self.lesson = Lesson.objects.create(
            section=section,
            title="Lucena",
            video_uid="vid_1",
            fen_positions=[{"fen": START, "comment": "Départ"}],
            pdf=pdf(),
        )
        self.preview = Lesson.objects.create(section=section, title="Intro", is_preview=True)

    def enroll(self, user=None):
        CourseEnrollment.objects.create(user=user or self.player, course=self.course)

    def lesson_url(self, lesson=None):
        return f"/api/v1/academy/lessons/{(lesson or self.lesson).pk}/"

    def buy(self, course=None, user=None):
        course = course or self.course
        self.client.force_authenticate(user or self.player)
        with mock.patch.object(
            gateway,
            "create_checkout_session",
            side_effect=lambda **kw: fake_session(kw["payment_id"]),
        ):
            return self.client.post(
                f"/api/v1/academy/courses/{course.slug}/checkout/",
                {"waive_withdrawal": True},
                format="json",
            )


class CatalogTests(AcademyBase):
    def test_only_published_courses_are_listed(self):
        Course.objects.create(coach=self.coach, title="Brouillon")
        res = APIClient().get("/api/v1/academy/courses/")
        self.assertEqual([c["slug"] for c in res.data["results"]], [self.course.slug])
        self.assertEqual(res.data["results"][0]["lessons_count"], 2)

    def test_outline_does_not_leak_content(self):
        res = APIClient().get(f"/api/v1/academy/courses/{self.course.slug}/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data["has_access"])
        lesson = res.data["sections"][0]["lessons"][0]
        self.assertEqual(lesson, {**lesson, "has_video": True, "has_pdf": True})
        body = str(res.data)
        self.assertNotIn("vid_1", body)
        self.assertNotIn(".pdf", body)

    def test_draft_course_not_purchasable(self):
        draft = Course.objects.create(coach=self.coach, title="Brouillon", price_cents=1000)
        self.assertEqual(self.buy(draft).status_code, 404)


@override_settings(**VIDEO_SETTINGS)
class LessonAccessTests(AcademyBase):
    def test_anonymous_gets_401(self):
        self.assertEqual(APIClient().get(self.lesson_url()).status_code, 401)

    def test_not_enrolled_gets_403(self):
        self.client.force_authenticate(self.player)
        res = self.client.get(self.lesson_url())
        self.assertEqual(res.status_code, 403)
        self.assertIn("Achète", res.data["detail"])

    def test_preview_lesson_is_public(self):
        res = APIClient().get(self.lesson_url(self.preview))
        self.assertEqual(res.status_code, 200)
        self.assertIsNone(res.data["pdf_url"])

    def test_enrolled_gets_signed_video_and_pdf(self):
        self.enroll()
        self.client.force_authenticate(self.player)
        res = self.client.get(self.lesson_url())
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["fen_positions"][0]["fen"], START)
        token = res.data["video_url"].split("/")[3]
        claims = jwt.decode(token, _KEY.public_key(), algorithms=["RS256"])
        self.assertEqual(claims["sub"], "vid_1")
        self.assertEqual(jwt.get_unverified_header(token)["kid"], "key123")

        download = APIClient().get(res.data["pdf_url"])
        self.assertEqual(download.status_code, 200)
        self.assertEqual(b"".join(download.streaming_content), PDF_BYTES)
        self.assertEqual(download["Cache-Control"], "private, no-store")

    def test_coach_sees_own_lessons(self):
        self.client.force_authenticate(self.coach)
        self.assertEqual(self.client.get(self.lesson_url()).status_code, 200)

    def test_pdf_link_rejected_when_tampered_or_reused_elsewhere(self):
        self.enroll()
        token = services.pdf_token(self.player, self.lesson)
        base = f"/api/v1/academy/lessons/{self.lesson.pk}/pdf/"
        self.assertEqual(APIClient().get(f"{base}?token={token}x").status_code, 403)
        other = f"/api/v1/academy/lessons/{self.preview.pk}/pdf/?token={token}"
        self.assertEqual(APIClient().get(other).status_code, 403)
        self.assertEqual(APIClient().get(base).status_code, 403)

    @override_settings(PRIVATE_DOWNLOAD_MAX_AGE=-1)
    def test_pdf_link_expires(self):
        self.enroll()
        token = services.pdf_token(self.player, self.lesson)
        url = f"/api/v1/academy/lessons/{self.lesson.pk}/pdf/?token={token}"
        res = APIClient().get(url)
        self.assertEqual(res.status_code, 403)
        self.assertIn("expiré", res.data["detail"])

    def test_pdf_link_revoked_when_access_lost(self):
        self.enroll()
        token = services.pdf_token(self.player, self.lesson)
        CourseEnrollment.objects.all().delete()
        url = f"/api/v1/academy/lessons/{self.lesson.pk}/pdf/?token={token}"
        self.assertEqual(APIClient().get(url).status_code, 403)


class PurchaseTests(AcademyBase):
    def test_split_with_venue(self):
        res = self.buy()
        self.assertEqual(res.status_code, 201, res.data)
        payment = Payment.objects.get()
        self.assertEqual(payment.sale_type, SaleType.COURSE)
        self.assertEqual(
            (payment.coach_amount_cents, payment.venue_amount_cents, payment.platform_amount_cents),
            (1400, 200, 400),
        )

    def test_without_venue_bar_share_goes_to_platform(self):
        self.course.venue = None
        self.course.save()
        self.buy()
        payment = Payment.objects.get()
        self.assertEqual(
            (payment.coach_amount_cents, payment.venue_amount_cents, payment.platform_amount_cents),
            (1400, 0, 600),
        )

    def test_paid_course_opens_access_and_queues_transfers(self):
        self.buy()
        payment = Payment.objects.get()
        self.post_event(self.completed_event(payment))
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.Status.PAID)
        self.assertTrue(CourseEnrollment.objects.filter(user=self.player).exists())
        transfers = dict(Transfer.objects.values_list("beneficiary", "amount_cents"))
        self.assertEqual(transfers, {"coach": 1400, "venue": 200})
        self.assertEqual(
            set(Transfer.objects.values_list("recipient__email", flat=True)),
            {"coach@test.fr", "bar@test.fr"},
        )
        self.client.force_authenticate(self.player)
        mine = self.client.get("/api/v1/academy/my-courses/").data
        self.assertEqual(mine["results"][0]["slug"], self.course.slug)

    def test_already_enrolled_cannot_buy_again(self):
        self.enroll()
        res = self.buy()
        self.assertEqual(res.status_code, 400)
        self.assertIn("déjà accès", res.data["detail"])

    def test_coach_cannot_buy_own_course(self):
        self.assertEqual(self.buy(user=self.coach).status_code, 400)

    def test_purchase_requires_withdrawal_waiver(self):
        self.client.force_authenticate(self.player)
        url = f"/api/v1/academy/courses/{self.course.slug}/checkout/"
        with mock.patch.object(gateway, "create_checkout_session") as create:
            for body in ({}, {"waive_withdrawal": False}):
                res = self.client.post(url, body, format="json")
                self.assertEqual(res.status_code, 400)
                self.assertIn("rétractation", res.data["detail"])
        create.assert_not_called()
        self.assertFalse(Payment.objects.exists())

    def test_waiver_is_recorded_on_the_payment(self):
        self.assertEqual(self.buy().status_code, 201)
        self.assertIsNotNone(Payment.objects.get().withdrawal_waived_at)

    def test_double_payment_flagged(self):
        self.buy()
        self.buy()
        first, second = Payment.objects.order_by("pk")
        self.post_event(self.completed_event(first, event_id="evt_a"))
        self.post_event(self.completed_event(second, event_id="evt_b"))
        second.refresh_from_db()
        self.assertEqual(second.status, Payment.Status.NEEDS_REVIEW)
        self.assertEqual(CourseEnrollment.objects.count(), 1)

    def test_free_course_enroll(self):
        free = Course.objects.create(
            coach=self.coach, title="Gratuit", status=Course.Status.PUBLISHED
        )
        self.client.force_authenticate(self.player)
        url = f"/api/v1/academy/courses/{free.slug}/enroll/"
        self.assertEqual(self.client.post(url).status_code, 201)
        self.assertEqual(self.client.post(url).status_code, 400)
        paid = f"/api/v1/academy/courses/{self.course.slug}/enroll/"
        self.assertEqual(self.client.post(paid).status_code, 400)

    def test_coach_sales(self):
        self.buy()
        self.post_event(self.completed_event(Payment.objects.get()))
        self.client.force_authenticate(self.coach)
        data = self.client.get("/api/v1/academy/manage/courses/sales/").data
        self.assertEqual((data["total_sales"], data["total_revenue_cents"]), (1, 1400))


class ManageTests(AcademyBase):
    def setUp(self):
        super().setUp()
        self.other_coach = User.objects.create_user(
            "coach2@test.fr", "Motdepasse123!", role=User.Role.COACH
        )

    def test_player_cannot_manage(self):
        self.client.force_authenticate(self.player)
        res = self.client.post("/api/v1/academy/manage/courses/", {"title": "X"}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_coach_creates_course_draft(self):
        self.client.force_authenticate(self.coach)
        res = self.client.post(
            "/api/v1/academy/manage/courses/",
            {"title": "Ouvertures", "price_cents": 1500, "venue_id": None},
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        course = Course.objects.get(slug=res.data["slug"])
        self.assertEqual((course.coach, course.status), (self.coach, Course.Status.DRAFT))

    def test_cannot_publish_empty_course(self):
        self.client.force_authenticate(self.coach)
        empty = Course.objects.create(coach=self.coach, title="Vide")
        res = self.client.patch(
            f"/api/v1/academy/manage/courses/{empty.slug}/", {"status": "published"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("leçon", res.data["detail"])

    def test_coach_cannot_touch_other_coach_content(self):
        self.client.force_authenticate(self.other_coach)
        url = f"/api/v1/academy/manage/courses/{self.course.slug}/"
        self.assertEqual(self.client.patch(url, {"title": "Pirate"}).status_code, 404)
        res = self.client.post(
            "/api/v1/academy/manage/sections/", {"course": self.course.pk, "title": "X"}
        )
        self.assertEqual(res.status_code, 400)
        lesson_url = f"/api/v1/academy/manage/lessons/{self.lesson.pk}/"
        self.assertEqual(self.client.delete(lesson_url).status_code, 404)

    def test_upload_lesson_with_pdf_and_fen(self):
        self.client.force_authenticate(self.coach)
        section = self.course.sections.first()
        res = self.client.post(
            "/api/v1/academy/manage/lessons/",
            {
                "section": section.pk,
                "title": "Philidor",
                "pdf": pdf(),
                "fen_positions": '[{"fen": "' + START + '", "comment": "ok"}]',
            },
            format="multipart",
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIs(res.data["pdf"], True)
        lesson = Lesson.objects.get(pk=res.data["id"])
        self.assertTrue(lesson.pdf.name.startswith(f"courses/{self.course.pk}/"))

    def test_rejects_fake_pdf_and_bad_fen(self):
        self.client.force_authenticate(self.coach)
        section = self.course.sections.first()
        res = self.client.post(
            "/api/v1/academy/manage/lessons/",
            {"section": section.pk, "title": "X", "pdf": pdf("x.pdf", b"MZ exe")},
            format="multipart",
        )
        self.assertEqual(res.status_code, 400)
        res = self.client.post(
            "/api/v1/academy/manage/lessons/",
            {"section": section.pk, "title": "X", "fen_positions": [{"fen": "8/8 w"}]},
            format="json",
        )
        self.assertEqual(res.status_code, 400)

    def test_rejects_oversized_pdf(self):
        self.client.force_authenticate(self.coach)
        with mock.patch.object(validators, "PDF_MAX_BYTES", 10):
            res = self.client.post(
                "/api/v1/academy/manage/lessons/",
                {"section": self.course.sections.first().pk, "title": "X", "pdf": pdf()},
                format="multipart",
            )
        self.assertEqual(res.status_code, 400)
        self.assertIn("20 Mo", res.data["detail"])

    def test_delete_course_archives(self):
        self.client.force_authenticate(self.coach)
        res = self.client.delete(f"/api/v1/academy/manage/courses/{self.course.slug}/")
        self.assertEqual(res.status_code, 204)
        self.course.refresh_from_db()
        self.assertEqual(self.course.status, Course.Status.ARCHIVED)

    def test_video_upload_url(self):
        self.client.force_authenticate(self.coach)
        url = f"/api/v1/academy/manage/lessons/{self.preview.pk}/video-upload/"
        upload = video.DirectUpload(
            upload_url="https://upload.cloudflarestream.com/x", video_uid="u9"
        )
        with mock.patch.object(video, "create_direct_upload", return_value=upload):
            res = self.client.post(url)
        self.assertEqual(res.status_code, 201)
        self.preview.refresh_from_db()
        self.assertEqual(self.preview.video_uid, "u9")

    def test_video_upload_unconfigured(self):
        self.client.force_authenticate(self.coach)
        url = f"/api/v1/academy/manage/lessons/{self.preview.pk}/video-upload/"
        self.assertEqual(self.client.post(url).status_code, 503)
