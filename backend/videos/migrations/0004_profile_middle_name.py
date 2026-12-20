from django.db import migrations, models


def split_existing_names(apps, schema_editor):
    """Até a v0.3 o nome completo ficava todo em first_name: divide em nome, nome do meio e sobrenome."""
    User = apps.get_model("auth", "User")
    Profile = apps.get_model("videos", "Profile")
    for u in User.objects.filter(last_name=""):
        parts = u.first_name.split()
        if len(parts) < 2:
            continue
        u.first_name, u.last_name = parts[0], parts[-1]
        u.save(update_fields=["first_name", "last_name"])
        p, _ = Profile.objects.get_or_create(user=u)
        p.middle_name = " ".join(parts[1:-1])
        p.save(update_fields=["middle_name"])


class Migration(migrations.Migration):
    dependencies = [("videos", "0003_profile"), ("auth", "0012_alter_user_first_name_max_length")]
    operations = [
        migrations.AddField(model_name="profile", name="middle_name",
                            field=models.CharField(blank=True, default="", max_length=150)),
        migrations.RunPython(split_existing_names, migrations.RunPython.noop),
    ]
