import { paragraphs, type Content, type MediaUse } from "./content";

export const presets = ["harborfield", "alder-trails", "sydnie", "blank"] as const;
export type Preset = typeof presets[number];

export const seedMedia = [
  { id: "sydnie-portrait", title: "Sydnie Hutchinson portrait", alt: "Sydnie Hutchinson smiling", width: 510, height: 690 },
  { id: "sydnie-poster", title: "Sydnie Hutchinson campaign poster", alt: "Sydnie Hutchinson for NC House District 108. Focused on the Future.", width: 900, height: 1273 },
  { id: "harborfield-poster", title: "Harborfield poster", alt: "Lighthouse and tidal shore on the Harborfield poster", width: 900, height: 1270 },
  { id: "alder-trails-poster", title: "Alder Trails poster", alt: "A moss-covered forest on the Alder Trails poster", width: 900, height: 1270 },
  { id: "harborfield-mark", title: "Harborfield lighthouse mark", alt: "Harborfield lighthouse mark", width: 96, height: 96 },
  { id: "alder-trails-mark", title: "Alder Trails tree mark", alt: "Alder Trails tree mark", width: 96, height: 96 },
] as const;

function identifier(position: number) {
  return `00000000-0000-4000-8000-${String(position).padStart(12, "0")}`;
}

function asset(item: typeof seedMedia[number]): MediaUse {
  return { id: item.id, alt: item.alt, x: 0.5, y: 0.5 };
}

export function initialContent(preset: Preset): Content {
  const seo = { title: "", description: "", canonical: null, shareTitle: "", shareDescription: "", image: null, index: null };
  const common: Content = {
    schemaVersion: 1,
    identity: { name: "", organization: "", description: "", favicon: null, logo: null, alternateLogo: null, shareImage: null },
    header: { disclosure: "", contact: null, socials: [], home: { label: "Home", destination: { kind: "top" } }, primary: null },
    socialStrip: { profile: null, profileLabel: "", posts: [] },
    about: { eyebrow: "ABOUT", emphasis: "", heading: "", bio: [], portrait: null, commitmentTitle: "Our commitments", commitments: [] },
    topics: { eyebrow: "", heading: "Our priorities", items: [] },
    seo: { defaults: { ...seo, index: false }, home: { ...seo } },
  };
  if (preset === "blank") return common;
  if (preset === "sydnie") {
    const name = "Sydnie Hutchinson";
    const office = "NC House · District 108";
    const tagline = "Focused on the Future";
    const description = "As a paralegal, Sydnie has helped people through difficult moments and seen how laws affect their lives. She is running to improve the policies that shape daily life in Gaston County.";
    const facebook = "https://www.facebook.com/people/Sydnie-Hutchinson-for-NC-House-108/61557177504020/";
    const portrait = asset(seedMedia[0]);
    const poster = asset(seedMedia[1]);
    const commitments = [
      "Make housing and everyday expenses more affordable in Gaston County.",
      "Invest in Gaston County’s local economy.",
      "Improve infrastructure and expand broadband access.",
      "Protect reproductive healthcare decisions and limit legislative overreach.",
      "Invest in public schools, teachers, and young people.",
      "Oppose partisan gerrymandering and listen to constituents.",
      "Make childcare more affordable in North Carolina.",
      "Expand access to affordable, high-quality healthcare.",
    ];
    const issues = [
      ["Public Education", "Invest in public schools, support teachers and school staff, and give students access to healthy school meals.",
        "Sydnie supports equitable K–12 funding, livable wages and good benefits for educators, and universal healthy school lunches. She supports North Carolina’s obligation to provide every child with a sound basic education."],
      ["Housing & Cost of Living", "Expand homeownership and affordable rentals, reduce homelessness, and address corporate purchases of single-family homes.",
        "Sydnie cites her own experience struggling to afford a local apartment. She supports limiting large corporate purchases of single-family homes, particularly in Gaston County, and expanding both homeownership and affordable rental options."],
      ["Healthcare", "Build on Medicaid expansion, address drug and hospital costs, and expand access to care in rural communities.",
        "Sydnie supports hospital price transparency, more rural providers, and stronger mental health, behavioral health, and substance-use treatment services."],
      ["Economic Growth", "", "Sydnie supports investing in workers and local businesses, supporting unions, lowering household costs, raising the minimum wage, and cutting taxes for working families."],
      ["Fundamental Rights", "", "Sydnie opposes voter suppression, partisan gerrymandering, restrictions on reproductive healthcare, and discrimination against LGBTQ+ North Carolinians."],
    ];
    return {
      ...common,
      identity: { ...common.identity, name, organization: name, description, shareImage: poster,
        brand: { navy: "#20253b", paper: "#fbf7ef", coral: "#ff8991" } },
      header: {
        ...common.header,
        disclosure: "Paid for by The Committee to Elect Sydnie Hutchinson",
        contact: { email: "sydniehutchinson.nchouse108@gmail.com", label: "Contact the campaign" },
        socials: [
          { platform: "LinkedIn", url: "https://www.linkedin.com/in/sydnie-hutchnison-830040138/", name: "" },
          { platform: "Facebook", url: facebook, name: "" },
          { platform: "Instagram", url: "https://www.instagram.com/sydniehutchinsonfornchouse108/", name: "" },
        ],
        primary: { label: "Donate", destination: { kind: "external", url: "https://secure.actblue.com/donate/committee-to-elect-sydnie-hutchinson-1" } },
      },
      socialStrip: { ...common.socialStrip, profile: facebook, profileLabel: "Follow the campaign on Facebook" },
      about: {
        ...common.about,
        heading: "Meet Sydnie", eyebrow: "About Sydnie", portrait, commitmentTitle: "My Commitment to You",
        bio: paragraphs(
          "Sydnie Hutchinson has spent her career as a paralegal helping people through some of the most difficult periods in their lives. That work showed her firsthand how legislation can affect the people and communities it is meant to serve.",
          "She is running for the North Carolina House to serve Gaston County and improve policies that make it harder for people and their communities to thrive.",
        ),
        campaign: { office, tagline, introduction: description, aboutLink: "Meet Sydnie", issuesLink: "Issues", updatesLink: "Updates", poster },
        commitments: commitments.map((text, index) => ({ id: identifier(index + 1), status: "included", text })),
      },
      topics: {
        eyebrow: "", heading: "My Views",
        items: issues.map(([label, summary, body], index) => ({ id: identifier(index + 30), status: "included", label, summary, body: paragraphs(body) })),
      },
      seo: { ...common.seo, defaults: { ...common.seo.defaults, title: `${name} for NC House District 108`, description } },
    };
  }
  const harbor = preset === "harborfield";
  const organization = harbor ? "Harborfield Community Alliance" : "Alder Trails Foundation";
  const lead = harbor ? "A stronger waterfront, together" : "Keep the trails open for everyone";
  const description = harbor
    ? "Harborfield connects neighbors and local organizations to care for the waterfront and make shared spaces welcoming. We bring volunteers and small businesses together to tend the shoreline, improve public access, and support the people who make this neighborhood home."
    : "Alder Trails works with neighbors and land stewards to care for the forest paths that connect our communities. We organize trail days, share practical outdoor education, and work to keep local trails safe, accessible, and healthy for the next generation.";
  const commits = harbor
    ? ["Keep public paths and waterfront access open.", "Support local shops and independent makers.", "Protect tidal habitats and reduce shoreline litter.", "Make neighborhood decisions easy to follow.", "Create welcoming spaces for families and older neighbors.", "Make room for local art and gatherings.", "Help residents find volunteer opportunities that fit their time.", "Share progress openly with our neighbors."]
    : ["Maintain well-marked, welcoming paths.", "Restore native habitat along busy trails.", "Offer volunteer days for all experience levels.", "Improve access to trail information.", "Work with local land stewards on erosion and drainage.", "Teach responsible trail use.", "Support safe access for schools and community groups.", "Report on completed work and upcoming needs."];
  const topics = harbor ? [
    ["Public access", "A waterfront feels like part of the neighborhood when everyone can reach it. We work with residents to identify missing connections, improve signs, and keep public routes easy to find. Feedback from families, people with disabilities, and longtime neighbors guides what we do first."],
    ["Local business", "The waterfront supports shops, makers, and jobs. We connect local businesses with neighborhood projects and look for ways to keep public improvements compatible with the day-to-day work that happens here."],
    ["Shoreline care", "Our volunteers organize shoreline cleanups and record what they find. That gives us a clearer picture of where litter collects and which small changes make the biggest difference."],
    ["Community spaces", "Public spaces should be useful throughout the year. We listen to neighbors about how they use parks and gathering places, then work with local partners on changes people can see and use."],
    ["Open decisions", "Residents should be able to see how priorities are set and how work is progressing. We share updates and invite questions before a project moves ahead."],
  ] : [
    ["Trail access", "Clear information and well-maintained paths make it easier for more people to enjoy the forest. We prioritize practical improvements such as reliable signs, predictable entry points, and clear information about trail conditions."],
    ["Habitat care", "Healthy trails depend on healthy forests. We work with local stewards to restore native plants and keep foot traffic away from areas that need time to recover."],
    ["Volunteer days", "Trail days bring neighbors together for work that fits different abilities and experience levels. A typical day includes a clear task, shared tools, and time to learn from the people who know the site best."],
    ["Outdoor learning", "Understanding how water, plants, and wildlife shape a trail helps people use it responsibly. We share field notes and hands-on activities for groups and individuals."],
    ["Trail maintenance", "We plan drainage, surface repairs, and seasonal work in consultation with local stewards. The goal is to keep routes usable while limiting unnecessary disturbance."],
  ];
  const portrait = asset(seedMedia[harbor ? 2 : 3]);
  const logo = asset(seedMedia[harbor ? 4 : 5]);
  const example = harbor ? "https://example.org/harborfield" : "https://example.com/alder-trails";
  return {
    ...common,
    identity: { name: organization, organization, description: harbor ? "A neighborhood alliance caring for the waterfront and its shared spaces." : "A community foundation caring for local forest trails.", favicon: logo, logo, alternateLogo: null, shareImage: portrait },
    header: {
      ...common.header,
      disclosure: harbor ? "A volunteer-led alliance for the Harborfield waterfront" : "A community-supported foundation for local trails",
      contact: { email: harbor ? "hello@harborfield.example" : "team@aldertrails.example", label: "" },
      socials: [
        { platform: "LinkedIn", url: `${example}/linkedin`, name: "" },
        { platform: "Facebook", url: `${example}/facebook`, name: "" },
        { platform: "Instagram", url: `${example}/instagram`, name: "" },
      ],
      primary: { label: harbor ? "Get involved" : "Support the trails", destination: { kind: "external", url: example } },
    },
    socialStrip: {
      profile: `${example}/facebook`, profileLabel: "Visit our social profile",
      posts: harbor ? [] : [
        {
          id: identifier(100), status: "included", author: organization, date: "2026-10-08",
          caption: "Volunteers cleared drainage channels after the first autumn rain. The north trail is open again.",
          url: `${example}/trail-day`, avatar: logo, photo: null,
        },
        {
          id: identifier(101), status: "included", author: organization, date: "2026-10-22",
          caption: "A new trail map is available. Check distance and footing before heading out.",
          url: `${example}/map`, avatar: logo, photo: null,
        },
      ],
    },
    about: {
      ...common.about,
      emphasis: organization.toUpperCase(), heading: lead, bio: paragraphs(description), portrait,
      commitments: commits.map((text, index) => ({ id: identifier(index + 1), status: "included", text })),
    },
    topics: {
      eyebrow: harbor ? "Have a different perspective? Let’s talk." : "See where we put our time and resources.",
      heading: harbor ? "Our priorities" : "What we work on",
      items: topics.map(([label, body], index) => ({ id: identifier(index + 30), status: "included", label, body: paragraphs(body) })),
    },
    seo: { defaults: { ...seo, title: `${organization} | ${lead}`, description: description.slice(0, 300), index: false }, home: { ...seo } },
  };
}
