import type { ModelCard } from '@roostorg/coop-types';

/** Model card for Sentinel: adopters supply the banks, so no model ships with it. */
export const MODEL_CARD: ModelCard = {
  modelName: 'Sentinel',
  version: 'Adopter-supplied banks',
  releaseDate: 'Ongoing',
  sections: [
    {
      id: 'trainingData',
      title: 'Training Data Sources',
      fields: [
        {
          label: 'Data Sources',
          value:
            'Sentinel scores content against sentence-transformer embeddings of example banks that each deployment curates and loads: a "positive" bank of rare or harmful examples and a "negative" bank of common, normal examples. No pretrained banks ship with this plugin, so result quality depends on the loaded banks.',
        },
      ],
    },
    {
      id: 'policyAndTaxonomy',
      title: 'Policy & Taxonomy Definitions',
      fields: [
        {
          label: 'Policies',
          value:
            'No fixed taxonomy. Sentinel is a general-purpose contrastive scorer: the "rare class" it detects is defined by the loaded positive and negative banks (for example, grooming language or a specific harassment pattern).',
        },
      ],
    },
    {
      id: 'annotationMethodology',
      title: 'Annotation Methodology',
      fields: [
        {
          label: 'Methodology',
          value:
            'Adopter-defined. Sentinel scores each message by its similarity to nearby positive-bank examples relative to negative-bank examples, then combines the scores across a conversation using skewness, which highlights a few unusually high-scoring messages. See the Roblox/sentinel repository for the algorithm.',
        },
      ],
    },
    {
      id: 'performanceBenchmarks',
      title: 'Performance Benchmarks',
      fields: [
        {
          label: 'Benchmarks',
          value:
            'Depends on the configured banks and sentence-transformer encoder; no standard benchmark applies to arbitrary banks. Evaluate the signal against labeled data from the deployment before using it in enforcement rules.',
        },
      ],
    },
    {
      id: 'biasAndLimitations',
      title: 'Bias Documentation & Known Limits',
      fields: [
        {
          label: 'Known Limitations',
          value:
            'Quality is limited by the encoder and by the size and diversity of the banks; small or unrepresentative banks produce less reliable scores. Sentinel scores text only. Its default aggregation requires at least 5 messages, so single messages and threads with fewer than 5 messages score 0. Skewness ranges from -1 to 1 and generally rises while fewer than half of the scored messages resemble the positive bank; it turns negative when more than half do, and it is near 0 when all scored messages have similar scores. Identical messages in one request count once.',
        },
      ],
    },
    {
      id: 'implementationGuidance',
      title: 'Implementation Guidance',
      fields: [
        {
          label: 'Deployment',
          value:
            'The plugin calls a self-hosted Sentinel API (https://github.com/UMass-Rescue/sentinel-api, which wraps the Roblox/sentinel library). Set the URL of the deployment this organization uses; the other settings are optional.',
        },
        {
          label: 'Credentials',
          value:
            'No API key is needed. Blank optional settings use the Sentinel API defaults.',
        },
      ],
    },
    {
      id: 'relevantLinks',
      title: 'Relevant Links',
      fields: [
        {
          label: 'Plugin and API',
          value: 'https://github.com/UMass-Rescue/sentinel-api',
        },
        {
          label: 'Sentinel library',
          value: 'https://github.com/Roblox/sentinel',
        },
      ],
    },
  ],
};
