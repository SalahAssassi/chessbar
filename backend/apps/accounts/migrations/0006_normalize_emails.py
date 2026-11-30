"""Emails existants passés en minuscules et sans espaces.

Si deux comptes deviennent identiques (« Simo@test.ma » et « simo@test.ma »), la migration
s'arrête sans rien modifier et liste les comptes concernés : la fusion est une décision humaine.
"""

from collections import defaultdict

from django.db import migrations


class DuplicateEmailsError(RuntimeError):
    pass


def normalize(email):
    return (email or "").strip().lower()


def lowercase_emails(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    groups = defaultdict(list)
    for pk, email in User.objects.values_list("pk", "email"):
        groups[normalize(email)].append((pk, email))

    duplicates = {key: rows for key, rows in groups.items() if len(rows) > 1}
    if duplicates:
        lines = [
            f"  {key} : " + ", ".join(f"#{pk} « {email} »" for pk, email in rows)
            for key, rows in sorted(duplicates.items())
        ]
        raise DuplicateEmailsError(
            "Comptes en double une fois les emails passés en minuscules. Rien n'a été modifié ;"
            " fusionnez ou renommez ces comptes, puis relancez la migration :\n" + "\n".join(lines)
        )

    for key, rows in groups.items():
        pk, email = rows[0]
        if email == key:
            continue
        user = User.objects.get(pk=pk)
        if user.username and user.username.strip().lower() == key:
            user.username = key
        user.email = key
        user.save(update_fields=["email", "username"])


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0005_organizer_application"),
    ]

    operations = [
        # Pas de retour arrière : la casse d'origine n'est pas conservée (et n'a pas d'usage)
        migrations.RunPython(lowercase_emails, migrations.RunPython.noop),
    ]
