"use strict";
/* ==========================================================================
   Website sections that can be edited from the dashboard.

   Each definition says which fields the editor shows, what the "items"
   list looks like, and the default text (the current live website) that
   is used until someone saves their own version.

   Add a new editable part of the site = add one entry here. No migration.
   ========================================================================== */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDefinition = exports.SECTION_KEYS = exports.SECTION_DEFINITIONS = exports.MEDIA = exports.LIMITS = exports.SETTINGS_ID = exports.SOCIAL_KEYS = exports.ICON_OPTIONS = void 0;
/** lucide-react icon names the editor offers for items */
exports.ICON_OPTIONS = [
    "Blocks",
    "Boxes",
    "Building2",
    "CalendarCheck",
    "CheckCircle2",
    "ClipboardList",
    "Clock",
    "Factory",
    "FileText",
    "Gauge",
    "Hammer",
    "HardHat",
    "Headphones",
    "Layers",
    "MapPin",
    "MessageCircle",
    "Package",
    "Phone",
    "Ruler",
    "ShieldCheck",
    "Sparkles",
    "Star",
    "Thermometer",
    "Timer",
    "Truck",
    "Wallet",
    "Warehouse",
    "Wrench",
];
exports.SOCIAL_KEYS = ["facebook", "instagram", "linkedin", "x", "youtube", "tiktok"];
exports.SETTINGS_ID = "default";
exports.LIMITS = {
    short: 160, // eyebrow, button text, item title
    title: 200,
    subtitle: 500,
    body: 5000,
    itemText: 600,
    url: 1000,
};
exports.MEDIA = {
    maxBytes: 5 * 1024 * 1024,
    // SVG is not allowed: it can carry scripts
    mimeTypes: [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/x-icon",
        "image/vnd.microsoft.icon",
    ],
};
// --------------------------------------------------------------------------
exports.SECTION_DEFINITIONS = [
    /* ------------------------------ HOME ------------------------------ */
    {
        key: "home.hero",
        page: "home",
        label: "Hero banner",
        description: "Big picture and headline at the top of the home page.",
        fields: {
            eyebrow: "Location tag",
            title: "Headline",
            subtitle: "Text under the headline",
            imageUrl: "Background picture",
            buttonText: "Main button text",
            buttonUrl: "Main button link",
        },
        items: {
            label: "Second button",
            fields: { title: "Button text", url: "Button link" },
            max: 1,
        },
        defaults: {
            EN: {
                eyebrow: "Douala, Cameroon",
                title: "Quality Concrete Blocks for Your Next Project",
                subtitle: "Hollow and solid blocks made on an automated press and delivered to your site, from a garden wall to a multi-storey build.",
                buttonText: "Request a quote",
                buttonUrl: "#quote",
                items: [{ title: "See our blocks", url: "#blocks" }],
            },
            FR: {
                eyebrow: "Douala, Cameroun",
                title: "Des parpaings de qualité pour votre prochain projet",
                subtitle: "Parpaings creux et pleins fabriqués sur presse automatique et livrés sur votre chantier, du mur de jardin au bâtiment à étages.",
                buttonText: "Demander un devis",
                buttonUrl: "#quote",
                items: [{ title: "Voir nos parpaings", url: "#blocks" }],
            },
        },
    },
    {
        key: "home.highlights",
        page: "home",
        label: "Highlights bar",
        description: "The four short points under the hero banner.",
        fields: {},
        items: {
            label: "Highlight",
            fields: { icon: "Icon", title: "Title", text: "Short text" },
            min: 1,
            max: 6,
        },
        defaults: {
            EN: {
                items: [
                    { icon: "Blocks", title: "Hollow and solid", text: "Several thicknesses available" },
                    { icon: "Factory", title: "Machine pressed", text: "Consistent shape and density" },
                    { icon: "Truck", title: "Delivery in Douala", text: "Straight to your site" },
                    { icon: "Clock", title: "Fast quotes", text: "Reply within 24 hours" },
                ],
            },
            FR: {
                items: [
                    { icon: "Blocks", title: "Creux et pleins", text: "Plusieurs épaisseurs disponibles" },
                    { icon: "Factory", title: "Pressés à la machine", text: "Forme et densité régulières" },
                    { icon: "Truck", title: "Livraison à Douala", text: "Directement sur votre chantier" },
                    { icon: "Clock", title: "Devis rapides", text: "Réponse sous 24 heures" },
                ],
            },
        },
    },
    {
        key: "home.blocks",
        page: "home",
        label: "Our blocks (price list)",
        description: "Heading and note around the price list. Prices come from Block Types.",
        fields: {
            eyebrow: "Small tag",
            title: "Title",
            subtitle: "Intro text",
            body: "Note under the list",
            buttonText: "Button text",
            buttonUrl: "Button link",
        },
        defaults: {
            EN: {
                eyebrow: "Price list · Douala, Cameroon",
                title: "Our blocks",
                subtitle: "Vibrated concrete blocks. Pick the block that suits your wall. Need a specific size? Tell us and we will check.",
                body: "Prices per block. Looking for a large quantity or a custom size?",
                buttonText: "Talk to our team",
                buttonUrl: "#quote",
            },
            FR: {
                eyebrow: "Tarifs · Douala, Cameroun",
                title: "Nos parpaings",
                subtitle: "Parpaings en béton vibré. Choisissez le bloc adapté à votre mur. Besoin d'une taille précise ? Dites-le-nous.",
                body: "Prix par bloc. Vous cherchez une grande quantité ou une taille sur mesure ?",
                buttonText: "Parler à notre équipe",
                buttonUrl: "#quote",
            },
        },
    },
    {
        key: "home.whyUs",
        page: "home",
        label: "Why choose us",
        description: "Dark section with the four quality points.",
        fields: {
            eyebrow: "Small tag",
            title: "Title",
            body: "Text",
            subtitle: "Highlight line (with shield icon)",
        },
        items: {
            label: "Reason",
            fields: { icon: "Icon", title: "Title", text: "Text" },
            min: 1,
            max: 6,
        },
        defaults: {
            EN: {
                eyebrow: "Why choose us",
                title: "A good wall starts with a good block",
                body: "From careful material selection to delivery at your site, we focus on the details that help your construction project move forward.",
                subtitle: "Quality you can build on",
                items: [
                    {
                        icon: "ShieldCheck",
                        title: "Consistent quality",
                        text: "Every block comes out of the same mould, with the same size and density.",
                    },
                    {
                        icon: "Layers",
                        title: "Proper mix",
                        text: "Cement, sand and aggregate batched carefully before pressing.",
                    },
                    {
                        icon: "Timer",
                        title: "Controlled curing",
                        text: "Blocks cure before delivery, so fewer break on site.",
                    },
                    {
                        icon: "Truck",
                        title: "Reliable delivery",
                        text: "We deliver on the agreed date so your crew is never left waiting.",
                    },
                ],
            },
            FR: {
                eyebrow: "Pourquoi nous choisir",
                title: "Un bon mur commence par un bon parpaing",
                body: "Du choix des matériaux à la livraison sur votre chantier, nous soignons chaque détail pour faire avancer votre projet.",
                subtitle: "Une qualité sur laquelle bâtir",
                items: [
                    {
                        icon: "ShieldCheck",
                        title: "Qualité constante",
                        text: "Chaque bloc sort du même moule, avec la même taille et la même densité.",
                    },
                    {
                        icon: "Layers",
                        title: "Bon dosage",
                        text: "Ciment, sable et granulats dosés avec soin avant le pressage.",
                    },
                    {
                        icon: "Timer",
                        title: "Séchage contrôlé",
                        text: "Les blocs sèchent avant livraison, donc moins de casse sur le chantier.",
                    },
                    {
                        icon: "Truck",
                        title: "Livraison fiable",
                        text: "Nous livrons à la date convenue pour que votre équipe n'attende jamais.",
                    },
                ],
            },
        },
    },
    {
        key: "home.about",
        page: "home",
        label: "Made in Douala",
        description: "Picture with the short company story.",
        fields: {
            eyebrow: "Small tag",
            title: "Title",
            body: "Text (empty line = new paragraph)",
            imageUrl: "Picture",
            buttonText: "Button text",
            buttonUrl: "Button link",
        },
        items: {
            label: "Badge",
            fields: { title: "Title", text: "Text" },
            max: 2,
        },
        defaults: {
            EN: {
                eyebrow: "Made in Douala",
                title: "Made in Douala, for Douala",
                body: "Gilbrice Blocks is part of Gilbrice Logistic Group. Our team checks every batch before it leaves the yard, because a solid build begins with good materials.\n\nWhether you are building a house, a shop or a warehouse, we help you estimate quantities and plan the delivery.",
                buttonText: "Talk to our team",
                buttonUrl: "#quote",
                items: [
                    { title: "Quality checked", text: "Every batch inspected before dispatch" },
                    { title: "Local production, local delivery", text: "Serving construction projects across Douala." },
                ],
            },
            FR: {
                eyebrow: "Fabriqué à Douala",
                title: "Fabriqué à Douala, pour Douala",
                body: "Gilbrice Blocks fait partie du groupe Gilbrice Logistic. Notre équipe contrôle chaque lot avant qu'il ne quitte le site, car une construction solide commence par de bons matériaux.\n\nQue vous construisiez une maison, une boutique ou un entrepôt, nous vous aidons à estimer les quantités et à planifier la livraison.",
                buttonText: "Parler à notre équipe",
                buttonUrl: "#quote",
                items: [
                    { title: "Qualité contrôlée", text: "Chaque lot inspecté avant expédition" },
                    { title: "Production locale, livraison locale", text: "Au service des chantiers de Douala." },
                ],
            },
        },
    },
    {
        key: "home.process",
        page: "home",
        label: "How it works",
        description: "The ordering steps.",
        fields: { eyebrow: "Small tag", title: "Title", subtitle: "Intro text" },
        items: {
            label: "Step",
            fields: { icon: "Icon", title: "Title", text: "Text" },
            min: 1,
            max: 6,
        },
        defaults: {
            EN: {
                eyebrow: "How it works",
                title: "Ordering is simple",
                subtitle: "From your first enquiry to delivery at your site, we make ordering concrete blocks straightforward.",
                items: [
                    {
                        icon: "ClipboardList",
                        title: "Tell us what you need",
                        text: "Block type, quantity and site address.",
                    },
                    {
                        icon: "FileText",
                        title: "Get your quote",
                        text: "A clear price with no surprises, within 24 hours.",
                    },
                    { icon: "Factory", title: "We produce", text: "Your order is pressed, cured and loaded." },
                    { icon: "Truck", title: "Delivery to site", text: "Blocks arrive on the planned date." },
                ],
            },
            FR: {
                eyebrow: "Comment ça marche",
                title: "Commander, c'est simple",
                subtitle: "De votre première demande à la livraison sur chantier, commander des parpaings devient facile.",
                items: [
                    {
                        icon: "ClipboardList",
                        title: "Dites-nous votre besoin",
                        text: "Type de bloc, quantité et adresse du chantier.",
                    },
                    {
                        icon: "FileText",
                        title: "Recevez votre devis",
                        text: "Un prix clair, sans surprise, sous 24 heures.",
                    },
                    {
                        icon: "Factory",
                        title: "Nous produisons",
                        text: "Votre commande est pressée, séchée et chargée.",
                    },
                    { icon: "Truck", title: "Livraison sur chantier", text: "Les blocs arrivent à la date prévue." },
                ],
            },
        },
    },
    {
        key: "home.cta",
        page: "home",
        label: "Call to action bar",
        description: "“Ready to get started?” bar.",
        fields: { title: "Title", subtitle: "Text", buttonText: "Button text", buttonUrl: "Button link" },
        defaults: {
            EN: {
                title: "Ready to get started?",
                subtitle: "Tell us about your project and request a quote.",
                buttonText: "Request a quote",
                buttonUrl: "#quote",
            },
            FR: {
                title: "Prêt à commencer ?",
                subtitle: "Parlez-nous de votre projet et demandez un devis.",
                buttonText: "Demander un devis",
                buttonUrl: "#quote",
            },
        },
    },
    {
        key: "home.quote",
        page: "home",
        label: "Get your quote",
        description: "Heading next to the quote form. Phone, WhatsApp, email and address come from Settings.",
        fields: {
            eyebrow: "Small tag",
            title: "Title",
            subtitle: "Text",
            body: "Bulk order note",
        },
        defaults: {
            EN: {
                eyebrow: "Request a quote",
                title: "Get your quote",
                subtitle: "Fill in the form and we will reply within 24 hours.",
                body: "Tell us your quantity and delivery location so we can help plan your order.",
            },
            FR: {
                eyebrow: "Demander un devis",
                title: "Obtenez votre devis",
                subtitle: "Remplissez le formulaire, nous répondons sous 24 heures.",
                body: "Indiquez la quantité et le lieu de livraison pour que nous planifiions votre commande.",
            },
        },
    },
    /* ------------------------------ ABOUT ------------------------------ */
    {
        key: "about.page",
        page: "about",
        label: "About page",
        description: "Company story and key numbers.",
        fields: {
            eyebrow: "Small tag",
            title: "Title",
            subtitle: "Intro",
            body: "Story (empty line = new paragraph)",
            imageUrl: "Picture",
        },
        items: {
            label: "Key number",
            fields: { value: "Number", title: "Label" },
            max: 4,
        },
        defaults: {
            EN: {
                eyebrow: "About us",
                title: "Building Douala, one block at a time",
                subtitle: "Gilbrice Blocks makes concrete blocks for homes, shops and warehouses across Douala.",
                body: "We are part of Gilbrice Logistic Group. Our blocks are pressed on an automated machine, cured on site and checked before delivery.",
                items: [],
            },
            FR: {
                eyebrow: "À propos",
                title: "Construire Douala, bloc après bloc",
                subtitle: "Gilbrice Blocks fabrique des parpaings pour maisons, boutiques et entrepôts à Douala.",
                body: "Nous faisons partie du groupe Gilbrice Logistic. Nos blocs sont pressés sur machine automatique, séchés sur site et contrôlés avant livraison.",
                items: [],
            },
        },
    },
    /* ----------------------------- CONTACT ----------------------------- */
    {
        key: "contact.page",
        page: "contact",
        label: "Contact page",
        description: "Heading of the contact page. Details and map come from Settings.",
        fields: { eyebrow: "Small tag", title: "Title", subtitle: "Text" },
        defaults: {
            EN: {
                eyebrow: "Contact",
                title: "Talk to our team",
                subtitle: "Call, WhatsApp or visit us. We usually reply the same day.",
            },
            FR: {
                eyebrow: "Contact",
                title: "Parlez à notre équipe",
                subtitle: "Appelez, écrivez sur WhatsApp ou passez nous voir. Réponse le jour même en général.",
            },
        },
    },
    /* ------------------------------ GLOBAL ----------------------------- */
    {
        key: "global.footer",
        page: "global",
        label: "Footer",
        description: "Short text under the logo in the footer.",
        fields: { body: "About text" },
        defaults: {
            EN: {
                body: "Building stronger communities with quality concrete blocks, reliable production, and dependable delivery. We bring construction materials and customer service together in one trusted platform.",
            },
            FR: {
                body: "Nous bâtissons des communautés plus solides grâce à des parpaings de qualité, une production fiable et une livraison sûre. Matériaux et service client réunis sur une plateforme de confiance.",
            },
        },
    },
];
exports.SECTION_KEYS = exports.SECTION_DEFINITIONS.map((d) => d.key);
const getDefinition = (key) => exports.SECTION_DEFINITIONS.find((d) => d.key === key);
exports.getDefinition = getDefinition;
