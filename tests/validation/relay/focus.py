"""Read the actually focused control from the lab desktop's AT-SPI tree."""

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib


def focused(node):
    try:
        for i in range(node.get_child_count()):
            child = node.get_child_at_index(i)
            if child is not None:
                label = focused(child)
                if label:
                    return label
        if node.get_state_set().contains(Atspi.StateType.FOCUSED):
            return node.get_name()
    except GLib.Error:
        # Nodes can disappear while a dialog or a browser tab is changing.
        return None
    return None


print(focused(Atspi.get_desktop(0)) or "")
