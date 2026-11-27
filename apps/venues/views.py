from rest_framework import permissions, viewsets

from .models import Venue
from .serializers import VenueSerializer


class IsOwnerOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.owner_id == request.user.id


class VenueViewSet(viewsets.ModelViewSet):
    """Public : liste des bars actifs. Propriétaire : crée / modifie sa fiche."""

    serializer_class = VenueSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, IsOwnerOrReadOnly]
    lookup_field = "slug"
    filterset_fields = ["city"]

    def get_queryset(self):
        qs = Venue.objects.prefetch_related("photos")
        if self.action == "list":
            return qs.filter(status=Venue.Status.ACTIVE)
        return qs

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)
