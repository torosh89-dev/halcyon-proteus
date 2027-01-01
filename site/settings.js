// Fill these in before the site goes public. The enquiry form and both policies read them.
window.HALCYON = {
  company: "",     // legal name of the business or person responsible for the site
  address: "",     // postal address for privacy requests
  email: "",       // where enquiries and privacy requests go. When set, the form opens an email to it.
  updated: "30 December 2026",   // when the policies last changed
  checked: "1 January 2027",     // when someone last checked the site against its accessibility statement

  // Colours customers can choose. true offers it, false hides it everywhere on the site.
  // The first one that is true is what people see before they choose. If only one is true, the colour buttons disappear.
  colours: {
    cream: true,
    charcoal: true,
    cedar: true,
    marigold: true,
    green: true,
    kingfisher: true,
    navy: true,
    mist: true,
  },
  // To leave a colour off one device only, list it here, for example: bowseye: ["charcoal", "navy"]
  notFor: {
    hoopoe: [],
    aetos: [],
    proteus: [],
    bowseye: [],
  },
};
