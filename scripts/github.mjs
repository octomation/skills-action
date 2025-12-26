// A minimal GitHub client: REST and GraphQL over fetch, with the token of the
// caller. A GET of something that does not exist returns null.

const API = process.env.GITHUB_API_URL || 'https://api.github.com'
const GRAPHQL = process.env.GITHUB_GRAPHQL_URL || `${API}/graphql`

export function client(token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'octomation-skills-action',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
  const rest = async (method, path, body) => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.status === 404 && method === 'GET') return null
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`)
    return res.status === 204 ? null : res.json()
  }
  // raw reads the bytes of a file of the Contents API with the raw media
  // type: base64 content stops at 1 MB, and a thumb may be 2 MiB. null on 404.
  const raw = async (path) => {
    const res = await fetch(`${API}${path}`, { headers: { ...headers, Accept: 'application/vnd.github.raw' } })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${await res.text()}`)
    return Buffer.from(await res.arrayBuffer())
  }
  const graphql = async (query, variables) => {
    const res = await fetch(GRAPHQL, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    })
    const json = await res.json()
    if (!res.ok || json.errors) {
      const err = new Error(`graphql: ${res.status} ${JSON.stringify(json.errors || json)}`)
      err.graphql = json.errors || []
      throw err
    }
    return json.data
  }
  return { rest, graphql, raw }
}

export const decode = (content) => Buffer.from(content, 'base64')

export function isStale(err) {
  return (err.graphql || []).some((e) => e.type === 'STALE_DATA' || /expected branch to point/i.test(e.message || ''))
}

export const CREATE_COMMIT = `
mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url signature { isValid state } }
  }
}`
