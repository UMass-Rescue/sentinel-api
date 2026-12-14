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
            'Sentinel scores content against sentence-transformer embeddings of example banks that you curate and load: a "positive" bank of rare or harmful examples and a "negative" bank of common, normal examples. No pretrained banks ship with this plugin, so result quality depends on the banks you load.',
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
            'No fixed taxonomy. Sentinel is a general-purpose contrastive scorer: the "rare class" it detects is defined by the positive and negative banks you load (for example, grooming language or a specific harassment pattern).',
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
            'Depends on the banks and sentence-transformer encoder you configure; there are no standard benchmark numbers for arbitrary banks. Evaluate against your own labeled data before using this signal in enforcement rules.',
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
            'Quality is bounded by the encoder and by the size and diversity of your banks; small or unrepresentative banks give noisy scores. Sentinel scores text only. Its default aggregation needs at least 5 messages, so single messages and short threads score 0.',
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
