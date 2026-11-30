/**
 * Minimal shape of the Twitter API v2 payloads we read.
 *
 * Only the fields this module touches are declared: the API returns far more,
 * and pretending to model all of it is how type files rot.
 */
interface TwitterUser {
   id: string
   name: string
   username: string
   profile_image_url: string
   verified?: boolean
}

interface TwitterMedia {
   media_key: string
   type: string
   url?: string
   width?: number
   height?: number
}

interface TwitterTweet {
   id: string
   text: string
   author_id: string
   created_at: string
   public_metrics: Record<string, number>
   attachments?: { media_keys: string[] }
   referenced_tweets?: { type: string; id: string }[]
}

interface TwitterResponse {
   data?: TwitterTweet[]
   includes?: {
      users: TwitterUser[]
      media: TwitterMedia[]
      tweets: TwitterTweet[]
   }
}

export const getTweets = async (ids: readonly string[]) => {
   if (ids.length === 0) {
      return []
   }

   const queryParams = new URLSearchParams({
      ids: ids.join(','),
      expansions:
         'author_id,attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id',
      'tweet.fields':
         'attachments,author_id,public_metrics,created_at,id,in_reply_to_user_id,referenced_tweets,text',
      'user.fields':
         'id,name,profile_image_url,protected,url,username,verified',
      'media.fields':
         'duration_ms,height,media_key,preview_image_url,type,url,width,public_metrics',
   })

   const response = await fetch(
      `https://api.twitter.com/2/tweets?${queryParams}`,
      {
         headers: {
            Authorization: `Bearer ${process.env.TWITTER_API_KEY}`,
         },
      }
   )

   const tweets = (await response.json()) as TwitterResponse
   const includes = tweets.includes ?? {
      users: [],
      media: [],
      tweets: [],
   }

   const getAuthorInfo = (authorId: string) => {
      return includes.users.find((user) => user.id === authorId)
   }

   const getReferencedTweets = (mainTweet: TwitterTweet) => {
      return (
         mainTweet.referenced_tweets?.map((referencedTweet) => {
            const fullReferencedTweet = includes.tweets.find(
               (tweet) => tweet.id === referencedTweet.id
            )
            /* v8 ignore next -- the API always expands a referenced tweet */
            if (!fullReferencedTweet) return null

            return {
               type: referencedTweet.type,
               author: getAuthorInfo(fullReferencedTweet.author_id),
               ...fullReferencedTweet,
            }
         }) || []
      )
   }

   // If the Twitter API key isn't set, don't break the build
   const allTweets: Record<string, unknown>[] = []

   for (const tweet of tweets.data ?? []) {
      allTweets.unshift({
         ...tweet,
         media:
            tweet.attachments?.media_keys.map((key) =>
               includes.media.find((media) => media.media_key === key)
            ) ?? [],
         referenced_tweets: getReferencedTweets(tweet),
         author: getAuthorInfo(tweet.author_id),
      })
   }

   return allTweets
}
