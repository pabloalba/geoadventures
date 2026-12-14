import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("adventures", "0005_quest_labels"),
    ]

    operations = [
        migrations.RenameModel("Waypoint", "Quest"),
        migrations.RenameField("quest", "quest_type", "challenge_type"),
        migrations.RenameField("quest", "quest_text", "challenge_text"),
        migrations.RenameField("quest", "quest_image", "challenge_image"),
        migrations.RenameField("option", "waypoint", "quest"),
        migrations.RenameField("attempt", "waypoint", "quest"),
        migrations.AlterField(
            model_name="quest",
            name="adventure",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="quests",
                to="adventures.adventure",
                verbose_name="adventure",
            ),
        ),
    ]
