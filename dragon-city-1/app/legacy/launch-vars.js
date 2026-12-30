'use strict';
// FlashVars adapted from the provided Desktop launcher template.
function launchVars(fb_sig_user,swf_version,language){
 const flashVars = {
        "swftoload":       "flash/" + swf_version,
        "use_assets_opt":  true,
        "urlServicesBase": "http://static.socialpointgames.com/static/dragoncity/",
        "fb_sig_user":     fb_sig_user,
        "language":        language,
        "skiphash12341":   "",
        "user_key":        "12304531",
        "getText":         "assets/locale/" + language + ".mo",
        "push_time":       "5",
        "offer_type":      "1",
        "fb_promo_uri":    "",
        "spdebug":         "1",
        "fb_sig_friends":  "2415066263560"
    };
 return Object.fromEntries(Object.entries(flashVars).map(([k,v])=>[k,String(v)]));
}
