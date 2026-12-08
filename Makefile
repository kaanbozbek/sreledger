PYTHON ?= python3
.PHONY: up down status logs test demo chaos reset
up down status logs test demo chaos reset:
	$(PYTHON) scripts/lab.py $@
