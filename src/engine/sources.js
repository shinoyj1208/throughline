// Every line on the map, top to bottom. The first six are tech, the rest are the wider world.
const LINES = [
  { id: 'ai', name: 'AI', tech: true },
  { id: 'code', name: 'Code', tech: true },
  { id: 'cloud', name: 'Cloud', tech: true },
  { id: 'security', name: 'Security', tech: true },
  { id: 'systems', name: 'Systems', tech: true },
  { id: 'industry', name: 'Tech industry', tech: true },
  { id: 'business', name: 'Business', tech: false },
  { id: 'world', name: 'World', tech: false },
  { id: 'science', name: 'Science', tech: false },
  { id: 'sport', name: 'Sport', tech: false },
];

// `fixed` keeps every story on the source's own line. Otherwise keywords decide, and `line` is the fallback.
const SOURCES = [
  { id: 'hn', name: 'Hacker News', kind: 'hn', url: 'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=60', line: 'industry' },
  { id: 'lobsters', name: 'Lobsters', kind: 'lobsters', url: 'https://lobste.rs/hottest.json', line: 'code' },
  { id: 'devto', name: 'DEV', kind: 'devto', url: 'https://dev.to/api/articles?top=2&per_page=20', line: 'code' },
  { id: 'github', name: 'GitHub Blog', kind: 'rss', url: 'https://github.blog/feed/', line: 'code' },
  { id: 'infoq', name: 'InfoQ', kind: 'rss', url: 'https://feed.infoq.com/', line: 'code' },
  { id: 'stackoverflow', name: 'Stack Overflow Blog', kind: 'rss', url: 'https://stackoverflow.blog/feed/', line: 'code' },
  { id: 'newstack', name: 'The New Stack', kind: 'rss', url: 'https://thenewstack.io/feed/', line: 'cloud' },
  { id: 'cloudflare', name: 'Cloudflare Blog', kind: 'rss', url: 'https://blog.cloudflare.com/rss/', line: 'cloud', fixed: true },
  { id: 'aws', name: 'AWS News', kind: 'rss', url: 'https://aws.amazon.com/blogs/aws/feed/', line: 'cloud', fixed: true },
  { id: 'kubernetes', name: 'Kubernetes Blog', kind: 'rss', url: 'https://kubernetes.io/feed.xml', line: 'cloud', fixed: true },
  { id: 'register', name: 'The Register', kind: 'rss', url: 'https://www.theregister.com/headlines.atom', line: 'industry' },
  { id: 'phoronix', name: 'Phoronix', kind: 'rss', url: 'https://www.phoronix.com/rss.php', line: 'systems', fixed: true },
  { id: 'bleeping', name: 'BleepingComputer', kind: 'rss', url: 'https://www.bleepingcomputer.com/feed/', line: 'security' },
  { id: 'hackernews', name: 'The Hacker News', kind: 'rss', url: 'https://feeds.feedburner.com/TheHackersNews', line: 'security', fixed: true },
  { id: 'krebs', name: 'Krebs on Security', kind: 'rss', url: 'https://krebsonsecurity.com/feed/', line: 'security', fixed: true },
  { id: 'ars', name: 'Ars Technica', kind: 'rss', url: 'https://feeds.arstechnica.com/arstechnica/index', line: 'industry' },
  { id: 'verge', name: 'The Verge', kind: 'rss', url: 'https://www.theverge.com/rss/index.xml', line: 'industry' },
  { id: 'techcrunch', name: 'TechCrunch', kind: 'rss', url: 'https://techcrunch.com/feed/', line: 'industry' },
  { id: 'wired', name: 'WIRED', kind: 'rss', url: 'https://www.wired.com/feed/rss', line: 'industry' },
  { id: 'bbc-business', name: 'BBC Business', kind: 'rss', url: 'https://feeds.bbci.co.uk/news/business/rss.xml', line: 'business', fixed: true },
  { id: 'guardian-business', name: 'Guardian Business', kind: 'rss', url: 'https://www.theguardian.com/uk/business/rss', line: 'business', fixed: true },
  { id: 'bbc-world', name: 'BBC World', kind: 'rss', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', line: 'world', fixed: true },
  { id: 'guardian-world', name: 'Guardian World', kind: 'rss', url: 'https://www.theguardian.com/world/rss', line: 'world', fixed: true },
  { id: 'aljazeera', name: 'Al Jazeera', kind: 'rss', url: 'https://www.aljazeera.com/xml/rss/all.xml', line: 'world', fixed: true },
  { id: 'npr', name: 'NPR', kind: 'rss', url: 'https://feeds.npr.org/1001/rss.xml', line: 'world', fixed: true },
  { id: 'bbc-science', name: 'BBC Science', kind: 'rss', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', line: 'science', fixed: true },
  { id: 'sciencedaily', name: 'ScienceDaily', kind: 'rss', url: 'https://www.sciencedaily.com/rss/top/science.xml', line: 'science', fixed: true },
  { id: 'bbc-sport', name: 'BBC Sport', kind: 'rss', url: 'https://feeds.bbci.co.uk/sport/rss.xml', line: 'sport', fixed: true },
  { id: 'guardian-sport', name: 'Guardian Sport', kind: 'rss', url: 'https://www.theguardian.com/sport/rss', line: 'sport', fixed: true },
];

module.exports = { LINES, SOURCES };
