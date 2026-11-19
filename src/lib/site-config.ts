/**
 * SINGLE SOURCE OF TRUTH for all name/address/phone (NAP) data, services,
 * and testimonials.
 *
 * The old site had the address spelled three different ways across four pages
 * ("Ilubu" vs "Ilobu", "Behinde" vs "Behind"). Nothing here may be duplicated
 * as a string literal in a component — always import from this file.
 *
 * Items marked TODO are unverified. Do not invent values for them.
 */

export const site = {
  name: "The Place Soteria Radiodiagnostics Center",
  shortName: "Soteria Radiodiagnostics",
  legalName: "The Place Soteria Radiodiagnostic Osogbo Ltd",
  tagline: "Seeing beyond the surface",
  secondaryTagline: "Clear images, confident care",
  description:
    "Private diagnostic imaging centre in Osogbo, Osun State. MRI, CT, ultrasound and musculoskeletal imaging, reported by qualified radiologists.",

  // TODO: confirm final domain once a valid TLS certificate is installed.
  url: "https://www.theplacesoteria.org",

  address: {
    street: "No. 3 Taiwo Oladiran Street",
    landmark: "Behind Brymor Hotel, off Ilobu Road",
    area: "Agunbelewo",
    city: "Osogbo",
    state: "Osun State",
    country: "Nigeria",
    countryCode: "NG",
    get oneLine() {
      return `${this.street}, ${this.landmark}, ${this.area}, ${this.city}, ${this.state}`;
    },
    get multiLine() {
      return [
        this.street,
        this.landmark,
        `${this.area}, ${this.city}`,
        this.state,
      ];
    },
  },

  phones: [
    { label: "Main line", display: "080 3394 1875", tel: "+2348033941875" },
    { label: "Clinic line", display: "070 8701 3129", tel: "+2347087013129" },
  ],

  whatsapp: {
    number: "2348033941875",
    display: "+234 803 394 1875",
    defaultMessage:
      "Hello Soteria Radiodiagnostics, I would like to ask about a scan.",
  },

  email: "info@theplacesoteria.org",

  /**
   * NOTE FOR THE CLIENT — UNRESOLVED CONFLICT.
   * The old website published: Mon-Fri 9am-6pm, Sat 9am-4pm.
   * The physical signboard at the gate reads: Mon-Fri 1-6pm, Sat 9am-2pm.
   * These cannot both be right. The website's hours are used below because
   * they are the wider window, but this MUST be confirmed before launch.
   */
  hours: [
    { days: "Monday – Friday", opens: "09:00", closes: "18:00", display: "9:00am – 6:00pm" },
    { days: "Saturday", opens: "09:00", closes: "16:00", display: "9:00am – 4:00pm" },
    { days: "Sunday", opens: null, closes: null, display: "Closed" },
  ],
  hoursNote: "Emergency and out-of-hours scans by arrangement — call ahead.",
  hoursUnconfirmed: true,

  // TODO: client to supply real, working profile URLs. Any entry left null is
  // not rendered. The old site shipped dead links and a Dribbble icon.
  social: {
    facebook: null as string | null,
    instagram: null as string | null,
    x: null as string | null,
  },
} as const;

export function whatsappLink(message?: string) {
  const text = encodeURIComponent(message ?? site.whatsapp.defaultMessage);
  return `https://wa.me/${site.whatsapp.number}?text=${text}`;
}

/* ------------------------------------------------------------------ */
/* Services                                                            */
/* ------------------------------------------------------------------ */

export type Service = {
  slug: string;
  name: string;
  short: string;
  /** One-sentence plain-English definition, from the client's own copy. */
  what: string;
  usedFor: string[];
  duration: string;
  ionisingRadiation: boolean;
  radiationNote: string;
  preparation: string[];
  whatYouFeel: string;
  reportTime: string;
  /** TODO: client to supply. null renders "Request a quote". */
  price: string | null;
};

export const services: Service[] = [
  {
    slug: "mri",
    name: "Magnetic Resonance Imaging (MRI)",
    short: "MRI",
    what: "MRI uses strong magnetic fields and radio waves to produce detailed images of organs, tissues and bone — without any X-rays.",
    usedFor: [
      "Brain, spine and nerve conditions",
      "Joint, ligament and cartilage injury",
      "Soft-tissue masses and swelling",
      "Detailed assessment where a CT or ultrasound was inconclusive",
    ],
    duration: "20 – 45 minutes, depending on the body part",
    ionisingRadiation: false,
    radiationNote:
      "MRI uses no ionising radiation. It is a magnet, not an X-ray.",
    preparation: [
      "Tell us in advance about any pacemaker, surgical clips, metal implant or shrapnel — some are unsafe in the scanner.",
      "Leave jewellery, watches and hair pins at home, or be ready to remove them.",
      "You may eat and take your usual medication unless we tell you otherwise.",
      "Bring any previous scans, films or reports you have.",
    ],
    whatYouFeel:
      "Nothing. The scanner is noisy — a loud knocking while images are taken — so you will be given ear protection. You must lie still, and you can speak to the radiographer at any point.",
    reportTime: "TODO: confirm turnaround with client",
    price: null,
  },
  {
    slug: "ct",
    name: "Computed Tomography (CT)",
    short: "CT scan",
    what: "CT combines X-rays with computer processing to produce detailed cross-sectional images of the structures inside your body.",
    usedFor: [
      "Head injury, stroke and internal bleeding",
      "Chest and abdominal disease",
      "Complex fractures and bone detail",
      "Rapid assessment in urgent situations",
    ],
    duration: "5 – 15 minutes",
    ionisingRadiation: true,
    radiationNote:
      "CT uses X-rays, a form of ionising radiation. We use the lowest dose that will still answer your doctor's question. Tell us if you are, or may be, pregnant.",
    preparation: [
      "You may be asked not to eat for a few hours beforehand — we will tell you when you book.",
      "Tell us if you are pregnant or think you might be.",
      "Tell us about any allergy to contrast dye or iodine, and about kidney problems.",
      "Wear loose clothing without metal fastenings.",
    ],
    whatYouFeel:
      "The scan itself is painless. If contrast dye is used, you may feel a brief warm flush and a metallic taste — both are normal and pass quickly.",
    reportTime: "TODO: confirm turnaround with client",
    price: null,
  },
  {
    slug: "ultrasound",
    name: "Abdominal Sonography (Ultrasound)",
    short: "Ultrasound",
    what: "Ultrasound uses high-frequency sound waves to examine the organs of the abdomen, detecting abnormalities and disease without using ionising radiation.",
    usedFor: [
      "Liver, gallbladder, kidneys, spleen and pancreas",
      "Abdominal pain and unexplained swelling",
      "Gallstones and kidney stones",
      "Follow-up of a known condition",
    ],
    duration: "15 – 30 minutes",
    ionisingRadiation: false,
    radiationNote:
      "Ultrasound uses no ionising radiation whatsoever. It is sound, not X-rays, which is why it is safe in pregnancy and can be repeated as often as needed.",
    preparation: [
      "For most abdominal scans, do not eat for 6 – 8 hours beforehand — food and gas obscure the view.",
      "For some scans you will be asked to drink water and keep a full bladder. We will tell you when you book.",
      "Keep taking your usual medication unless told otherwise.",
      "Wear a two-piece outfit so your abdomen is easy to reach.",
    ],
    whatYouFeel:
      "A cool gel on the skin and steady pressure from the probe. It is not painful, though it can feel firm over a tender area.",
    reportTime: "TODO: confirm turnaround with client",
    price: null,
  },
  {
    slug: "musculoskeletal",
    name: "Musculoskeletal Imaging",
    short: "Musculoskeletal",
    what: "A specialised branch of radiology focused on the bones, muscles, joints, tendons, ligaments and soft tissues of the body.",
    usedFor: [
      "Sports and workplace injury",
      "Suspected fracture or dislocation",
      "Arthritis and joint degeneration",
      "Persistent back, shoulder, knee or hip pain",
    ],
    duration: "15 – 40 minutes, depending on the technique used",
    ionisingRadiation: true,
    radiationNote:
      "Depends on the technique. Plain X-ray and CT use ionising radiation; MRI and ultrasound do not. Your radiologist chooses the method that answers the question with the least exposure.",
    preparation: [
      "Bring any previous films, scans or reports for the same body part — comparison matters.",
      "Bring your referral letter if your doctor gave you one.",
      "Wear loose clothing that lets us reach the area being examined.",
      "Tell us if you are pregnant or think you might be.",
    ],
    whatYouFeel:
      "You may be asked to hold the limb or joint in particular positions. Tell the radiographer if a position hurts — there is almost always another way.",
    reportTime: "TODO: confirm turnaround with client",
    price: null,
  },
  {
    slug: "anatomical-assessment",
    name: "Anatomical Assessment",
    short: "Anatomical assessment",
    what: "A medical evaluation of the body's structures, organs, tissues and bones, to identify abnormalities or changes from their normal appearance.",
    usedFor: [
      "General screening and health checks",
      "Investigating a symptom with no obvious cause",
      "Establishing a baseline before treatment",
      "Monitoring a known condition over time",
    ],
    duration: "Varies with the structures being examined",
    ionisingRadiation: false,
    radiationNote:
      "Depends on which imaging method is chosen. We will tell you before the appointment which applies to you.",
    preparation: [
      "Preparation depends on what is being assessed — we will give you specific instructions when you book.",
      "Bring previous scans, reports and a list of your current medication.",
      "Tell us if you are pregnant or think you might be.",
    ],
    whatYouFeel:
      "Depends on the method used. Whatever is involved, the radiographer will explain each step before it happens.",
    reportTime: "TODO: confirm turnaround with client",
    price: null,
  },
];

export function getService(slug: string) {
  return services.find((s) => s.slug === slug);
}

/* ------------------------------------------------------------------ */
/* Testimonials — the four genuine ones only.                          */
/* The template's fake "Roger Scott, Marketing Manager" is gone.       */
/* ------------------------------------------------------------------ */

export const testimonials = [
  {
    quote:
      "Your clinic provides excellent radiology services, and I am impressed with the level of professionalism.",
    name: "Omotayo Sola",
  },
  {
    quote:
      "Your centre is a good example of how healthcare services should be delivered with dignity and compassion.",
    name: "Ebenezer Brown",
    role: "Former patient",
  },
  {
    quote:
      "I am impressed with the way your staff explain procedures to patients before examinations.",
    name: "Babatope Kenneth",
  },
  {
    quote:
      "You have demonstrated that quality healthcare should always come with compassion and respect.",
    name: "Adewale Thompson",
  },
];

/* ------------------------------------------------------------------ */
/* Navigation                                                          */
/* ------------------------------------------------------------------ */

export const navLinks = [
  { href: "/services", label: "Services" },
  { href: "/patient-info", label: "Patient info" },
  { href: "/for-doctors", label: "For doctors" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];
