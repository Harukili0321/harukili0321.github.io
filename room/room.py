"""把整间屋子搭起来。工具在 kit.py，四面墙分别在 front / right / back / left，地面和天花板在 shell。"""
import back
import bpy
import front
import kit as K
import left
import right
import shell
from kit import EYE, MARKS  # noqa: F401


def build(low=False, city=None, city_info=None, show_city=True, only=None):
    """only 给出墙名时只搭那几面（调试时快一些）。"""
    K.start(low)
    vl = bpy.context.view_layer
    for g in K.LIGHTS:
        vl.lightgroups.add(name=g)
    shell.build()
    for name, part in (("front", front), ("right", right), ("back", back), ("left", left)):
        if not only or name in only:
            part.build()
    if not low:
        shell.lights()
        front.lights(city, city_info, show_city)
        for name, part in (("right", right), ("back", back), ("left", left)):
            if not only or name in only:
                part.lights()
    return MARKS
