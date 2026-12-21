import { describe, expect, it } from 'vitest';
import {
  parseGithubList,
  parseGithubMembers,
  parseGitlabList,
  parseGitlabMembers,
  parseRemoteUrl
} from '../src/git/mergeRequest';

describe('parseRemoteUrl', () => {
  it('parses GitHub SSH remotes', () => {
    expect(parseRemoteUrl('git@github.com:acme/repo.git')).toEqual({
      provider: 'github',
      host: 'github.com',
      webBase: 'https://github.com/acme/repo'
    });
  });

  it('parses GitLab HTTPS remotes with subgroups', () => {
    expect(parseRemoteUrl('https://gitlab.com/acme/team/repo.git')).toEqual({
      provider: 'gitlab',
      host: 'gitlab.com',
      webBase: 'https://gitlab.com/acme/team/repo'
    });
  });

  it('parses Bitbucket remotes with a port', () => {
    expect(parseRemoteUrl('ssh://git@bitbucket.org:7999/acme/repo.git')).toEqual({
      provider: 'bitbucket',
      host: 'bitbucket.org',
      webBase: 'https://bitbucket.org/acme/repo'
    });
  });

  it('keeps the host for unrecognized providers', () => {
    expect(parseRemoteUrl('git@git.example.com:acme/repo.git')).toEqual({
      provider: 'unknown',
      host: 'git.example.com',
      webBase: 'https://git.example.com/acme/repo'
    });
  });

  it('rejects empty, invalid and non-project remotes', () => {
    expect(parseRemoteUrl('')).toBeUndefined();
    expect(parseRemoteUrl('not a url')).toBeUndefined();
    expect(parseRemoteUrl('git@github.com:repo.git')).toBeUndefined();
  });
});

describe('parseGithubList', () => {
  it('maps author and review requests', () => {
    const items = parseGithubList(
      JSON.stringify([
        {
          number: 12,
          title: 'Fix login',
          state: 'OPEN',
          url: 'https://github.com/acme/repo/pull/12',
          headRefName: 'fix/login',
          baseRefName: 'main',
          updatedAt: '2026-01-02T03:04:05Z',
          isDraft: false,
          author: { login: 'alice' },
          reviewRequests: [{ login: 'bob' }, { slug: 'team-a' }]
        }
      ])
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: '12',
      state: 'open',
      source: 'fix/login',
      target: 'main',
      author: 'alice',
      reviewers: ['bob']
    });
  });
});

describe('parseGitlabList', () => {
  it('maps author and unique reviewers', () => {
    const items = parseGitlabList(
      JSON.stringify([
        {
          iid: 7,
          title: 'Fix fee',
          state: 'opened',
          web_url: 'https://gitlab.com/acme/repo/-/merge_requests/7',
          source_branch: 'fix/fee',
          target_branch: 'release',
          updated_at: '2026-01-02T03:04:05Z',
          author: { username: 'carol' },
          reviewers: [
            { username: 'dave' },
            { username: 'dave' },
            { name: 'No username' }
          ]
        }
      ])
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: '7',
      state: 'opened',
      author: 'carol',
      reviewers: ['dave']
    });
  });
});

describe('parseGithubMembers', () => {
  it('maps logins and optional names', () => {
    expect(
      parseGithubMembers(
        JSON.stringify([
          { login: 'alice', name: 'Alice' },
          { login: ' bob ', name: '   ' },
          { name: 'No login' }
        ])
      )
    ).toEqual([
      { username: 'alice', name: 'Alice' },
      { username: 'bob', name: undefined }
    ]);
  });

  it('returns an empty list for empty data', () => {
    expect(parseGithubMembers('[]')).toEqual([]);
  });

  it('throws on invalid JSON', () => {
    expect(() => parseGithubMembers('not json')).toThrow();
  });
});

describe('parseGitlabMembers', () => {
  it('maps usernames and names', () => {
    expect(
      parseGitlabMembers(
        JSON.stringify([
          { username: 'carol', name: 'Carol' },
          { username: '', name: 'No username' },
          { username: 'dave' }
        ])
      )
    ).toEqual([
      { username: 'carol', name: 'Carol' },
      { username: 'dave', name: undefined }
    ]);
  });

  it('returns an empty list for empty data', () => {
    expect(parseGitlabMembers('[]')).toEqual([]);
  });
});
