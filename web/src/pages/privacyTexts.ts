import type { Language } from '../texts'

/** The date of the texts below. Change it here and in server/app/accounts.py together: everybody is then asked to agree again. */
export const PRIVACY_DATE = '2026-12-29'

export type SiteOwner = { owner: string; contact: string; host: string; tunnel: string }
type Section = { title: string; lines: string[] }
type Page = { title: string; updated: string; short: string; missing: string; sections: (site: SiteOwner) => Section[] }

const CNIL = 'https://www.cnil.fr/fr/plaintes'
const AEPD = 'https://www.aepd.es'

export const PRIVACY: Record<Language, Page> = {
  en: {
    title: 'Privacy page',
    updated: 'Last change:',
    short: 'In short: we keep a made-up name, a password, your code and your stars. No ads, no tracking, no real name, no email.',
    missing: 'The person who runs this site has not filled in their name and contact yet.',
    sections: ({ owner, contact, host, tunnel }) => [
      { title: 'Who is responsible', lines: [
        ...(owner ? [`${owner} runs this site and decides what happens with the data.`] : []),
        ...(contact ? [`Questions or requests: ${contact}`] : []),
        ...(host ? [`The site is hosted by ${host}.`] : []),
        ...(tunnel ? [`The site runs on a personal computer that belongs to the person above. ${tunnel}, an American company, carries everything between your device and that computer. It sees your internet address, and it could technically read what passes through. It keeps some technical information for a while, by its own rules.`] : []),
      ] },
      { title: 'What we keep', lines: [
        'Your player name. Invent one, and never use your real name.',
        'Your password, scrambled so that nobody can read it.',
        'The code you write, your stars, and whether you used a hint or a solution.',
        'The day you joined, the day of your last visit, and when you or your parent agreed to this page.',
      ] },
      { title: 'What we use for a moment only', lines: [
        'The internet address of your device, for one hour at most, to stop people who guess passwords or make many accounts. We never write it down.',
      ] },
      { title: 'Why', lines: ['Only to let you log in, to remember where you are, and to keep the site safe. We do not sell or share anything.'] },
      { title: 'In your browser', lines: [
        'One cookie keeps you logged in for 30 days. Your browser also remembers your language. That is all.',
        'Your programs run in your own browser, not on our computer.',
      ] },
      { title: 'How long', lines: [
        'Until you delete your account. Accounts that nobody visits for 24 months are deleted.',
        'Safety copies disappear after 14 days.',
      ] },
      { title: 'Under 15', lines: ['A parent or guardian must agree together with you before you join. They can ask us to show or delete everything at any time.'] },
      { title: 'Your rights', lines: [
        'On the page "My account" you can take all your data along, change your password, or delete everything.',
        'You or your parents can also contact us to see, correct or delete your data, or to change your mind.',
        `If you are not happy with our answer, you can complain to the authority that protects data in your country. In France it is the CNIL: ${CNIL}`,
      ] },
    ],
  },
  fr: {
    title: 'Charte de confidentialité',
    updated: 'Dernière modification\u00a0:',
    short: 'En bref\u00a0: nous gardons un nom inventé, un mot de passe, ton code et tes étoiles. Pas de publicité, pas de pistage, pas de vrai nom, pas d\'e-mail.',
    missing: "La personne qui gère ce site n'a pas encore indiqué son nom et son contact.",
    sections: ({ owner, contact, host, tunnel }) => [
      { title: 'Qui est responsable', lines: [
        ...(owner ? [`${owner} gère ce site et décide de ce que deviennent les données.`] : []),
        ...(contact ? [`Questions ou demandes\u00a0: ${contact}`] : []),
        ...(host ? [`Le site est hébergé par ${host}.`] : []),
        ...(tunnel ? [`Le site tourne sur un ordinateur personnel, celui de la personne ci-dessus. ${tunnel}, une entreprise américaine, transporte tout ce qui passe entre ton appareil et cet ordinateur. Elle voit ton adresse internet et pourrait techniquement lire ce qui passe. Elle garde un moment des informations techniques, selon ses propres règles.`] : []),
      ] },
      { title: 'Ce que nous gardons', lines: [
        "Ton nom de joueur. Invente-le, et n'utilise jamais ton vrai nom.",
        'Ton mot de passe, brouillé pour que personne ne puisse le lire.',
        'Le code que tu écris, tes étoiles, et si tu as utilisé un indice ou une solution.',
        'Le jour de ton inscription, celui de ta dernière visite, et quand toi ou ton parent avez accepté cette charte.',
      ] },
      { title: "Ce que nous n'utilisons qu'un instant", lines: [
        "L'adresse internet de ton appareil, pendant une heure au plus, pour arrêter ceux qui devinent des mots de passe ou créent beaucoup de comptes. Nous ne l'enregistrons jamais.",
      ] },
      { title: 'Pourquoi', lines: ['Seulement pour te connecter, retenir où tu en es et protéger le site. Nous ne vendons et ne partageons rien.'] },
      { title: 'Dans ton navigateur', lines: [
        "Un cookie garde ta connexion pendant 30 jours. Ton navigateur retient aussi ta langue. C'est tout.",
        "Tes programmes tournent dans ton propre navigateur, pas sur notre ordinateur.",
      ] },
      { title: 'Combien de temps', lines: [
        "Jusqu'à ce que tu supprimes ton compte. Les comptes sans visite pendant 24 mois sont supprimés.",
        'Les copies de sécurité disparaissent après 14 jours.',
      ] },
      { title: 'Moins de 15 ans', lines: ["Un parent ou un tuteur doit donner son accord avec toi avant l'inscription. Il peut nous demander à tout moment de montrer ou de supprimer toutes les données."] },
      { title: 'Tes droits', lines: [
        'Sur la page «\u00a0Mon compte\u00a0», tu peux emporter toutes tes données, changer ton mot de passe ou tout supprimer.',
        "Toi ou tes parents pouvez aussi nous contacter pour voir, corriger ou supprimer tes données, ou pour changer d'avis.",
        `Si notre réponse ne te convient pas, tu peux te plaindre à la CNIL, qui protège les données en France\u00a0: ${CNIL}`,
      ] },
    ],
  },
  es: {
    title: 'Página de privacidad',
    updated: 'Último cambio:',
    short: 'En resumen: guardamos un nombre inventado, una contraseña, tu código y tus estrellas. Sin anuncios, sin rastreo, sin nombre real y sin correo.',
    missing: 'La persona que lleva este sitio todavía no ha indicado su nombre y su contacto.',
    sections: ({ owner, contact, host, tunnel }) => [
      { title: 'Quién es responsable', lines: [
        ...(owner ? [`${owner} lleva este sitio y decide qué pasa con los datos.`] : []),
        ...(contact ? [`Preguntas o peticiones: ${contact}`] : []),
        ...(host ? [`El sitio está alojado por ${host}.`] : []),
        ...(tunnel ? [`El sitio funciona en un ordenador personal, el de la persona de arriba. ${tunnel}, una empresa estadounidense, transporta todo lo que pasa entre tu aparato y ese ordenador. Ve tu dirección de internet y técnicamente podría leer lo que pasa. Guarda durante un tiempo información técnica, según sus propias reglas.`] : []),
      ] },
      { title: 'Lo que guardamos', lines: [
        'Tu nombre de jugador. Invéntalo y no uses nunca tu nombre real.',
        'Tu contraseña, revuelta para que nadie pueda leerla.',
        'El código que escribes, tus estrellas y si usaste una pista o una solución.',
        'El día en que te uniste, el de tu última visita y cuándo tú o tu padre o madre aceptasteis esta página.',
      ] },
      { title: 'Lo que usamos solo un momento', lines: [
        'La dirección de internet de tu aparato, durante una hora como máximo, para frenar a quien adivina contraseñas o crea muchas cuentas. Nunca la guardamos.',
      ] },
      { title: 'Por qué', lines: ['Solo para que puedas entrar, para recordar por dónde vas y para proteger el sitio. No vendemos ni compartimos nada.'] },
      { title: 'En tu navegador', lines: [
        'Una cookie mantiene tu sesión durante 30 días. Tu navegador también recuerda tu idioma. Eso es todo.',
        'Tus programas funcionan en tu propio navegador, no en nuestro ordenador.',
      ] },
      { title: 'Cuánto tiempo', lines: [
        'Hasta que borres tu cuenta. Las cuentas sin visitas durante 24 meses se borran.',
        'Las copias de seguridad desaparecen después de 14 días.',
      ] },
      { title: 'Menores de 15 años', lines: ['Tu padre, tu madre o tu tutor debe dar su acuerdo contigo antes de que te unas. Puede pedirnos en cualquier momento ver o borrar todos los datos.'] },
      { title: 'Tus derechos', lines: [
        'En la página «Mi cuenta» puedes llevarte todos tus datos, cambiar tu contraseña o borrarlo todo.',
        'Tú o tus padres también podéis escribirnos para ver, corregir o borrar tus datos, o para cambiar de opinión.',
        `Si nuestra respuesta no te convence, puedes reclamar ante la autoridad que protege los datos en tu país. En España es la AEPD: ${AEPD}`,
      ] },
    ],
  },
}
