# Reporting a harmful app

If an app in the Store does something it shouldn't, like sending your data somewhere it doesn't mention,
trying to get around Papertop's sandbox, or misleading you, open an issue with the **A harmful app**
form. Include the app, its version and what you saw. Store apps are public code, so a report here can
point at the lines that do it.

A harmful app is taken out of `catalog.json` right away, so the Store stops offering it. Copies people
already installed stay until they remove them.

This repository is for the apps in the Store. A weakness in Papertop itself, its sandbox included,
belongs in Papertop's own repository, which will take those reports once it's public.
