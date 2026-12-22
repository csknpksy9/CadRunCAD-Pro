"""Machining: from the solid model to tool paths and programs for the machine.

geom.py   the part and the raw stock as seen by the tool, offsets, arcs
drop.py   how low a tool can go over a freeform surface
mill.py   milling and drilling, turn.py turning
holes.py  finds what there is to machine
post.py   programs for Fanuc, Siemens, Heidenhain, Mazak and others
job.py    puts these together for the server
"""
