from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    """20 éléments par page ; le client peut en demander jusqu'à 100 (?page_size=)."""

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100
