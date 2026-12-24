"""What the stage and the runner say to learners, in every language."""

LANGUAGES = ("en", "fr", "es")
_language = "en"

_TEXTS = {
    # --- the stage ---
    "not_a_number": {
        "en": "{name} must be a number, but it is {value!r}.",
        "fr": "{name} doit être un nombre, mais c'est {value!r}.",
        "es": "{name} debe ser un número, pero es {value!r}.",
    },
    "too_big": {
        "en": "{name} became too big to draw.",
        "fr": "{name} est devenu trop grand pour être dessiné.",
        "es": "{name} es demasiado grande para dibujarlo.",
    },
    "stage_full": {
        "en": "The stage is full! It can hold {count} things. Is something being created again and again?",
        "fr": "La scène est pleine ! Elle peut contenir {count} objets. Est-ce que quelque chose est créé en boucle ?",
        "es": "¡El escenario está lleno! Caben {count} cosas. ¿Se está creando algo una y otra vez?",
    },
    "long_show": {
        "en": "That is a very long show! Try fewer steps, or check that your loop ends.",
        "fr": "Quel long spectacle ! Essaie avec moins d'étapes, ou vérifie que ta boucle se termine.",
        "es": "¡Qué espectáculo tan largo! Prueba con menos pasos o comprueba que tu bucle termina.",
    },
    "wait_range": {
        "en": "wait() needs between 0 and 10 seconds.",
        "fr": "wait() accepte entre 0 et 10 secondes.",
        "es": "wait() acepta entre 0 y 10 segundos.",
    },
    "unknown_background": {
        "en": "I do not know the background {name!r}. Try one of: {known}.",
        "fr": "Je ne connais pas le décor {name!r}. Essaie : {known}.",
        "es": "No conozco el fondo {name!r}. Prueba con: {known}.",
    },
    "unknown_look": {
        "en": "I do not know the look {name!r}. Try one of: {known}.",
        "fr": "Je ne connais pas l'apparence {name!r}. Essaie : {known}.",
        "es": "No conozco el aspecto {name!r}. Prueba con: {known}.",
    },
    "unknown_key": {
        "en": "I do not know the key {name!r}. Try one of: {known}.",
        "fr": "Je ne connais pas la touche {name!r}. Essaie : {known}.",
        "es": "No conozco la tecla {name!r}. Prueba con: {known}.",
    },
    # --- the runner ---
    "too_much_output": {
        "en": "(too much to show)",
        "fr": "(trop long pour tout afficher)",
        "es": "(demasiado largo para mostrarlo todo)",
    },
    "works": {"en": "It works!", "fr": "Ça marche !", "es": "¡Funciona!"},
    "stopped": {
        "en": "Your code stopped with an error: {message}",
        "fr": "Ton code s'est arrêté sur une erreur : {message}",
        "es": "Tu código se detuvo por un error: {message}",
    },
    "stopped_on_line": {
        "en": "Your code stopped with an error on line {line}: {message}",
        "fr": "Ton code s'est arrêté sur une erreur à la ligne {line} : {message}",
        "es": "Tu código se detuvo por un error en la línea {line}: {message}",
    },
    "keep_variable": {
        "en": "Keep a variable called {name} in your program.",
        "fr": "Garde une variable appelée {name} dans ton programme.",
        "es": "Conserva una variable llamada {name} en tu programa.",
    },
    "missing_name": {
        "en": "I cannot find anything called {name}. Did you create it?",
        "fr": "Je ne trouve rien qui s'appelle {name}. L'as-tu créé ?",
        "es": "No encuentro nada que se llame {name}. ¿Lo has creado?",
    },
    "not_a_function": {
        "en": "{name} should be a function. Start it with: def {name}(",
        "fr": "{name} doit être une fonction. Commence par : def {name}(",
        "es": "{name} debe ser una función. Empieza con: def {name}(",
    },
    "no_update": {
        "en": "Your game needs a function called update(). It runs again and again.",
        "fr": "Ton jeu a besoin d'une fonction appelée update(). Elle tourne en boucle.",
        "es": "Tu juego necesita una función llamada update(). Se ejecuta una y otra vez.",
    },
    # --- hints for Python's own errors ---
    "IndentationError": {
        "en": "Check the spaces at the start of the line. Code inside a block needs 4 spaces.",
        "fr": "Vérifie les espaces au début de la ligne. Le code d'un bloc commence par 4 espaces.",
        "es": "Revisa los espacios al principio de la línea. El código de un bloque lleva 4 espacios.",
    },
    "NameError": {
        "en": "Python does not know this name. Check the spelling, and that you created it first.",
        "fr": "Python ne connaît pas ce nom. Vérifie l'orthographe, et que tu l'as créé avant.",
        "es": "Python no conoce este nombre. Revisa cómo está escrito y que lo hayas creado antes.",
    },
    "TypeError": {
        "en": "Two things do not fit together here, like adding a number to words.",
        "fr": "Deux choses ne vont pas ensemble ici, comme ajouter un nombre à des mots.",
        "es": "Aquí hay dos cosas que no encajan, como sumar un número y palabras.",
    },
    "ValueError": {
        "en": "The kind of value is right, but Python cannot use this one.",
        "fr": "C'est le bon type de valeur, mais Python ne peut pas utiliser celle-ci.",
        "es": "El tipo de valor es correcto, pero Python no puede usar este.",
    },
    "IndexError": {
        "en": "You asked for a place that is not in the list. Remember that lists start at 0.",
        "fr": "Tu demandes une place qui n'est pas dans la liste. N'oublie pas : les listes commencent à 0.",
        "es": "Pides un lugar que no está en la lista. Recuerda que las listas empiezan en 0.",
    },
    "KeyError": {
        "en": "This key is not in the dictionary.",
        "fr": "Cette clé n'est pas dans le dictionnaire.",
        "es": "Esta clave no está en el diccionario.",
    },
    "AttributeError": {
        "en": "This thing has no part with that name. Check the spelling after the dot.",
        "fr": "Cet objet n'a rien qui porte ce nom. Vérifie l'orthographe après le point.",
        "es": "Este objeto no tiene nada con ese nombre. Revisa lo que hay después del punto.",
    },
    "ZeroDivisionError": {
        "en": "Nobody can divide by zero, not even a computer!",
        "fr": "Personne ne peut diviser par zéro, même pas un ordinateur !",
        "es": "¡Nadie puede dividir entre cero, ni siquiera un ordenador!",
    },
    "RecursionError": {
        "en": "A function keeps calling itself and never stops.",
        "fr": "Une fonction s'appelle elle-même sans jamais s'arrêter.",
        "es": "Una función se llama a sí misma y nunca para.",
    },
    "ModuleNotFoundError": {
        "en": "Python cannot find that module. Check the spelling after import.",
        "fr": "Python ne trouve pas ce module. Vérifie l'orthographe après import.",
        "es": "Python no encuentra ese módulo. Revisa lo que hay después de import.",
    },
    "UnboundLocalError": {
        "en": "The function changes a variable from outside. Add a line with 'global' and its name.",
        "fr": "La fonction change une variable de l'extérieur. Ajoute une ligne avec 'global' et son nom.",
        "es": "La función cambia una variable de fuera. Añade una línea con 'global' y su nombre.",
    },
    "SyntaxError": {
        "en": "Python cannot read this line. Look for a missing bracket, quote or colon.",
        "fr": "Python n'arrive pas à lire cette ligne. Cherche une parenthèse, un guillemet ou un deux-points oublié.",
        "es": "Python no puede leer esta línea. Busca un paréntesis, unas comillas o dos puntos que falten.",
    },
    "EOFError": {
        "en": "input() does not work here. Put the value in a variable instead.",
        "fr": "input() ne marche pas ici. Mets plutôt la valeur dans une variable.",
        "es": "input() no funciona aquí. Pon el valor en una variable.",
    },
}


def set_language(language):
    global _language
    if language not in LANGUAGES:
        raise ValueError(f"Unknown language: {language}")
    _language = language


def knows(key):
    return key in _TEXTS


def tell(key, **values):
    return _TEXTS[key][_language].format(**values)
