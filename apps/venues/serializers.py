from rest_framework import serializers

from .models import Venue, VenuePhoto


class VenuePhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = VenuePhoto
        fields = ["id", "image", "position"]


class VenueSerializer(serializers.ModelSerializer):
    photos = VenuePhotoSerializer(many=True, read_only=True)

    class Meta:
        model = Venue
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "cover",
            "photos",
            "address",
            "city",
            "postal_code",
            "latitude",
            "longitude",
            "capacity",
            "website",
            "status",
        ]
        read_only_fields = ["slug", "status"]
