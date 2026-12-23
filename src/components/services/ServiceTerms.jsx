// Terms of Neezi Ads and CS Support, accepted when a brand applies (ServiceSettings.jsx). A change of meaning here needs a new
// svc_settings.terms_version in the database, so that who accepted which text stays known.
const li = { margin: "0 0 8px" };

export default function ServiceTerms({ service }) {
  const ads = service === "ads";
  return (
    <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.65, color: "var(--ne-text)" }}>
      <li style={li}><b>eNeezam sirf service deta hai.</b> {ads
        ? "Neezi (eNeezam) aap ke brand ke Meta ads banata, lagata aur chalata hai."
        : "eNeezam ki team aap ke brand ki taraf se orders confirm karti hai, booking karti hai aur courier complaints aur customer ke sawal sambhalti hai."} Bechne wala (seller) hamesha brand owner hai, eNeezam nahi.</li>
      <li style={li}><b>eNeezam ke numbers:</b> customers se call aur WhatsApp ke liye eNeezam ke numbers istemal ho sakte hain. Yeh sirf aap ke brand ki taraf se raabta hai. Number eNeezam ka hone se eNeezam product ka seller, malik ya zimmedar nahi banta.</li>
      <li style={li}><b>Product ki poori zimmedari brand owner ki hai:</b> kharab, faulty, expired, ghalat, nakli (fake / counterfeit / copy), mana ya ghair-qanooni product, us ki quality, asar, licence, price, warranty, exchange aur refund sab brand owner ke zimme hain. eNeezam in mein se kisi cheez ka zimmedar nahi.</li>
      <li style={li}><b>Shikayat aur qanooni maamla:</b> customer, trademark owner, Meta, courier ya kisi idaray ki taraf se product ya brand ke daway par koi shikayat, claim, jurmana ya case aaye to us ka jawab aur kharcha brand owner dega. Agar is wajah se eNeezam ka nuqsan ho (number band hona, jurmana, legal kharcha) to woh bhi brand owner ada karega.</li>
      <li style={li}><b>Sahi maloomat:</b> product ke daway, tasveerein, videos, price aur stock ki maloomat sach honi chahiye aur un ke istemal ka haq brand owner ke paas hona chahiye. Ghalat daway ki zimmedari brand owner ki hai.</li>
      {ads ? (
        <>
          <li style={li}><b>Ad budget alag hai:</b> Meta ka ad budget aur us ka tax brand owner apne ad account se khud Meta ko deta hai. eNeezam ki fee us se alag hai.</li>
          <li style={li}><b>Fee:</b> service on hone ke baad aane wale har us order par lagti hai jo customer ko deliver ho jaye, chahe order ad se aaya ho ya kahin aur se. Rate order ki cart value ke mutabiq hai. Cancel aur return orders par fee nahi.</li>
          <li style={li}><b>Nateeje ki guarantee nahi:</b> sales, ROAS ya orders ki tadaad ki koi guarantee nahi. Meta agar ad reject kare ya account, page ya pixel band kare to woh Meta ka faisla hai.</li>
        </>
      ) : (
        <>
          <li style={li}><b>Fee:</b> service on hone ke baad aane wale har us order par lagti hai jo courier par book ho jaye. Rate order ki cart value ke mutabiq hai. Booking cancel ho jaye to fee nahi lagti. Book hone ke baad return hone par fee wapas nahi hoti, kyun ke kaam ho chuka hota hai.</li>
          <li style={li}><b>Confirmation:</b> team customer ke jawab par order confirm karti hai. Customer baad mein parcel na le ya ghalat maloomat de to us ka nuqsan eNeezam ke zimme nahi.</li>
        </>
      )}
      <li style={li}><b>NeX courier lazmi hai:</b> yeh service sirf un brands ke liye hai jo NeX (Neezam Express) istemal karte hain. Aap ki NeX ki KYC hi is service ki KYC maani jayegi, aur <a href="/nex-terms" target="_blank" rel="noreferrer" style={{ color: "var(--ne-accent)" }}>NeX ki terms</a> bhi lagu rahengi.</li>
      <li style={li}><b>Payment:</b> fee aap ki NeX payment se kaati jati hai. Payment kam ho to baqi raqam agli payment mein katti hai. Jahan eNeezam direct transfer tay kare wahan fee eNeezam ke bank account mein bhejni hoti hai. Fee na milne par service rok di ja sakti hai.</li>
      <li style={li}><b>Service rokna:</b> brand owner kabhi bhi service band karwa sakta hai. Mana ya nakli product, dhoka, bohat zyada shikayat ya fee na dene par eNeezam service foran rok sakta hai. Band hone se pehle ke orders ki fee phir bhi deni hogi.</li>
      <li style={li}><b>Tabdeeli:</b> rates ya terms badalne ki itlaa pehle di jayegi. Pehle ginay gaye orders ki fee nahi badalti.</li>
    </ol>
  );
}
