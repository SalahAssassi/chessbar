from django.apps import AppConfig


class AccountsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.accounts"
    verbose_name = "Comptes"

    def ready(self):
        from django.contrib import admin

        from . import receivers  # noqa: F401

        admin.site.index_template = "admin/chessbar_index.html"
        admin.site.site_header = "Administration ChessBar"
        admin.site.site_title = "ChessBar"
