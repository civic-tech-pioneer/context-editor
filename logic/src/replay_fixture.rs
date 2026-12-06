//! Store-produced replay snapshots shared with the page tests (design/TECHNICAL.md section 8).
pub const EXPECTED: &str = r###"{
  "views": [
    {
      "changes": [],
      "focus": [],
      "fragments": [],
      "log": [],
      "pending": false,
      "relations": []
    },
    {
      "changes": [
        {
          "op": "{\"op\":\"create\",\"id\":\"f1\",\"kind\":\"project\",\"body\":\"bike sharing\",\"format\":\"text\"}",
          "seq": 1,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f2\",\"kind\":\"vision\",\"body\":\"Vision\",\"format\":\"text\"}",
          "seq": 2,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r1\",\"from\":\"f2\",\"to\":\"f1\",\"label\":\"part-of\"}",
          "seq": 3,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f3\",\"kind\":\"section\",\"body\":\"Goal\",\"format\":\"text\"}",
          "seq": 4,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r2\",\"from\":\"f3\",\"to\":\"f2\",\"label\":\"part-of\"}",
          "seq": 5,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f4\",\"kind\":\"statement\",\"body\":\"Anyone unlocks a bike in ten seconds.\",\"format\":\"text\"}",
          "seq": 6,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r3\",\"from\":\"f4\",\"to\":\"f3\",\"label\":\"part-of\"}",
          "seq": 7,
          "utt": 1
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f4\"]}",
          "seq": 8,
          "utt": 1
        }
      ],
      "focus": [
        "f4"
      ],
      "fragments": [
        {
          "body": "bike sharing",
          "format": "text",
          "id": "f1",
          "kind": "project",
          "retracted": false,
          "versions": [
            {
              "body": "bike sharing",
              "change": 1,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Vision",
          "format": "text",
          "id": "f2",
          "kind": "vision",
          "retracted": false,
          "versions": [
            {
              "body": "Vision",
              "change": 2,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Goal",
          "format": "text",
          "id": "f3",
          "kind": "section",
          "retracted": false,
          "versions": [
            {
              "body": "Goal",
              "change": 4,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Anyone unlocks a bike in ten seconds.",
          "format": "text",
          "id": "f4",
          "kind": "statement",
          "retracted": false,
          "versions": [
            {
              "body": "Anyone unlocks a bike in ten seconds.",
              "change": 6,
              "n": 1,
              "utt": 1
            }
          ]
        }
      ],
      "log": [
        {
          "cause": null,
          "changes": [
            1,
            2,
            3,
            4,
            5,
            6,
            7,
            8
          ],
          "seq": 1,
          "state": "translated",
          "text": "New project: bike sharing. Vision: anyone unlocks a bike in ten seconds."
        }
      ],
      "pending": false,
      "relations": [
        {
          "change": 3,
          "from": "f2",
          "id": "r1",
          "label": "part-of",
          "to": "f1",
          "utt": 1
        },
        {
          "change": 5,
          "from": "f3",
          "id": "r2",
          "label": "part-of",
          "to": "f2",
          "utt": 1
        },
        {
          "change": 7,
          "from": "f4",
          "id": "r3",
          "label": "part-of",
          "to": "f3",
          "utt": 1
        }
      ]
    },
    {
      "changes": [
        {
          "op": "{\"op\":\"create\",\"id\":\"f1\",\"kind\":\"project\",\"body\":\"bike sharing\",\"format\":\"text\"}",
          "seq": 1,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f2\",\"kind\":\"vision\",\"body\":\"Vision\",\"format\":\"text\"}",
          "seq": 2,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r1\",\"from\":\"f2\",\"to\":\"f1\",\"label\":\"part-of\"}",
          "seq": 3,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f3\",\"kind\":\"section\",\"body\":\"Goal\",\"format\":\"text\"}",
          "seq": 4,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r2\",\"from\":\"f3\",\"to\":\"f2\",\"label\":\"part-of\"}",
          "seq": 5,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f4\",\"kind\":\"statement\",\"body\":\"Anyone unlocks a bike in ten seconds.\",\"format\":\"text\"}",
          "seq": 6,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r3\",\"from\":\"f4\",\"to\":\"f3\",\"label\":\"part-of\"}",
          "seq": 7,
          "utt": 1
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f4\"]}",
          "seq": 8,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f5\",\"kind\":\"functional\",\"body\":\"Functional\",\"format\":\"text\"}",
          "seq": 9,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r4\",\"from\":\"f5\",\"to\":\"f1\",\"label\":\"part-of\"}",
          "seq": 10,
          "utt": 2
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f6\",\"kind\":\"section\",\"body\":\"Map\",\"format\":\"text\"}",
          "seq": 11,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r5\",\"from\":\"f6\",\"to\":\"f5\",\"label\":\"part-of\"}",
          "seq": 12,
          "utt": 2
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f7\",\"kind\":\"statement\",\"body\":\"The app shows nearby bikes on a map.\",\"format\":\"text\"}",
          "seq": 13,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r6\",\"from\":\"f7\",\"to\":\"f6\",\"label\":\"part-of\"}",
          "seq": 14,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r7\",\"from\":\"f7\",\"to\":\"f4\",\"label\":\"realises\"}",
          "seq": 15,
          "utt": 2
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f7\"]}",
          "seq": 16,
          "utt": 2
        }
      ],
      "focus": [
        "f7"
      ],
      "fragments": [
        {
          "body": "bike sharing",
          "format": "text",
          "id": "f1",
          "kind": "project",
          "retracted": false,
          "versions": [
            {
              "body": "bike sharing",
              "change": 1,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Vision",
          "format": "text",
          "id": "f2",
          "kind": "vision",
          "retracted": false,
          "versions": [
            {
              "body": "Vision",
              "change": 2,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Goal",
          "format": "text",
          "id": "f3",
          "kind": "section",
          "retracted": false,
          "versions": [
            {
              "body": "Goal",
              "change": 4,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Anyone unlocks a bike in ten seconds.",
          "format": "text",
          "id": "f4",
          "kind": "statement",
          "retracted": false,
          "versions": [
            {
              "body": "Anyone unlocks a bike in ten seconds.",
              "change": 6,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Functional",
          "format": "text",
          "id": "f5",
          "kind": "functional",
          "retracted": false,
          "versions": [
            {
              "body": "Functional",
              "change": 9,
              "n": 1,
              "utt": 2
            }
          ]
        },
        {
          "body": "Map",
          "format": "text",
          "id": "f6",
          "kind": "section",
          "retracted": false,
          "versions": [
            {
              "body": "Map",
              "change": 11,
              "n": 1,
              "utt": 2
            }
          ]
        },
        {
          "body": "The app shows nearby bikes on a map.",
          "format": "text",
          "id": "f7",
          "kind": "statement",
          "retracted": false,
          "versions": [
            {
              "body": "The app shows nearby bikes on a map.",
              "change": 13,
              "n": 1,
              "utt": 2
            }
          ]
        }
      ],
      "log": [
        {
          "cause": null,
          "changes": [
            1,
            2,
            3,
            4,
            5,
            6,
            7,
            8
          ],
          "seq": 1,
          "state": "translated",
          "text": "New project: bike sharing. Vision: anyone unlocks a bike in ten seconds."
        },
        {
          "cause": null,
          "changes": [
            9,
            10,
            11,
            12,
            13,
            14,
            15,
            16
          ],
          "seq": 2,
          "state": "translated",
          "text": "Functionally, the app shows nearby bikes on a map."
        }
      ],
      "pending": false,
      "relations": [
        {
          "change": 3,
          "from": "f2",
          "id": "r1",
          "label": "part-of",
          "to": "f1",
          "utt": 1
        },
        {
          "change": 5,
          "from": "f3",
          "id": "r2",
          "label": "part-of",
          "to": "f2",
          "utt": 1
        },
        {
          "change": 7,
          "from": "f4",
          "id": "r3",
          "label": "part-of",
          "to": "f3",
          "utt": 1
        },
        {
          "change": 10,
          "from": "f5",
          "id": "r4",
          "label": "part-of",
          "to": "f1",
          "utt": 2
        },
        {
          "change": 12,
          "from": "f6",
          "id": "r5",
          "label": "part-of",
          "to": "f5",
          "utt": 2
        },
        {
          "change": 14,
          "from": "f7",
          "id": "r6",
          "label": "part-of",
          "to": "f6",
          "utt": 2
        },
        {
          "change": 15,
          "from": "f7",
          "id": "r7",
          "label": "realises",
          "to": "f4",
          "utt": 2
        }
      ]
    },
    {
      "changes": [
        {
          "op": "{\"op\":\"create\",\"id\":\"f1\",\"kind\":\"project\",\"body\":\"bike sharing\",\"format\":\"text\"}",
          "seq": 1,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f2\",\"kind\":\"vision\",\"body\":\"Vision\",\"format\":\"text\"}",
          "seq": 2,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r1\",\"from\":\"f2\",\"to\":\"f1\",\"label\":\"part-of\"}",
          "seq": 3,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f3\",\"kind\":\"section\",\"body\":\"Goal\",\"format\":\"text\"}",
          "seq": 4,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r2\",\"from\":\"f3\",\"to\":\"f2\",\"label\":\"part-of\"}",
          "seq": 5,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f4\",\"kind\":\"statement\",\"body\":\"Anyone unlocks a bike in ten seconds.\",\"format\":\"text\"}",
          "seq": 6,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r3\",\"from\":\"f4\",\"to\":\"f3\",\"label\":\"part-of\"}",
          "seq": 7,
          "utt": 1
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f4\"]}",
          "seq": 8,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f5\",\"kind\":\"functional\",\"body\":\"Functional\",\"format\":\"text\"}",
          "seq": 9,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r4\",\"from\":\"f5\",\"to\":\"f1\",\"label\":\"part-of\"}",
          "seq": 10,
          "utt": 2
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f6\",\"kind\":\"section\",\"body\":\"Map\",\"format\":\"text\"}",
          "seq": 11,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r5\",\"from\":\"f6\",\"to\":\"f5\",\"label\":\"part-of\"}",
          "seq": 12,
          "utt": 2
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f7\",\"kind\":\"statement\",\"body\":\"The app shows nearby bikes on a map.\",\"format\":\"text\"}",
          "seq": 13,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r6\",\"from\":\"f7\",\"to\":\"f6\",\"label\":\"part-of\"}",
          "seq": 14,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r7\",\"from\":\"f7\",\"to\":\"f4\",\"label\":\"realises\"}",
          "seq": 15,
          "utt": 2
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f7\"]}",
          "seq": 16,
          "utt": 2
        },
        {
          "op": "{\"op\":\"revise\",\"id\":\"f4\",\"body\":\"Anyone unlocks a bike in thirty seconds.\"}",
          "seq": 17,
          "utt": 3
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f4\"]}",
          "seq": 18,
          "utt": 3
        }
      ],
      "focus": [
        "f4"
      ],
      "fragments": [
        {
          "body": "bike sharing",
          "format": "text",
          "id": "f1",
          "kind": "project",
          "retracted": false,
          "versions": [
            {
              "body": "bike sharing",
              "change": 1,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Vision",
          "format": "text",
          "id": "f2",
          "kind": "vision",
          "retracted": false,
          "versions": [
            {
              "body": "Vision",
              "change": 2,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Goal",
          "format": "text",
          "id": "f3",
          "kind": "section",
          "retracted": false,
          "versions": [
            {
              "body": "Goal",
              "change": 4,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Anyone unlocks a bike in thirty seconds.",
          "format": "text",
          "id": "f4",
          "kind": "statement",
          "retracted": false,
          "versions": [
            {
              "body": "Anyone unlocks a bike in ten seconds.",
              "change": 6,
              "n": 1,
              "utt": 1
            },
            {
              "body": "Anyone unlocks a bike in thirty seconds.",
              "change": 17,
              "n": 2,
              "utt": 3
            }
          ]
        },
        {
          "body": "Functional",
          "format": "text",
          "id": "f5",
          "kind": "functional",
          "retracted": false,
          "versions": [
            {
              "body": "Functional",
              "change": 9,
              "n": 1,
              "utt": 2
            }
          ]
        },
        {
          "body": "Map",
          "format": "text",
          "id": "f6",
          "kind": "section",
          "retracted": false,
          "versions": [
            {
              "body": "Map",
              "change": 11,
              "n": 1,
              "utt": 2
            }
          ]
        },
        {
          "body": "The app shows nearby bikes on a map.",
          "format": "text",
          "id": "f7",
          "kind": "statement",
          "retracted": false,
          "versions": [
            {
              "body": "The app shows nearby bikes on a map.",
              "change": 13,
              "n": 1,
              "utt": 2
            }
          ]
        }
      ],
      "log": [
        {
          "cause": null,
          "changes": [
            1,
            2,
            3,
            4,
            5,
            6,
            7,
            8
          ],
          "seq": 1,
          "state": "translated",
          "text": "New project: bike sharing. Vision: anyone unlocks a bike in ten seconds."
        },
        {
          "cause": null,
          "changes": [
            9,
            10,
            11,
            12,
            13,
            14,
            15,
            16
          ],
          "seq": 2,
          "state": "translated",
          "text": "Functionally, the app shows nearby bikes on a map."
        },
        {
          "cause": null,
          "changes": [
            17,
            18
          ],
          "seq": 3,
          "state": "translated",
          "text": "Ten seconds is too ambitious, make it thirty."
        }
      ],
      "pending": false,
      "relations": [
        {
          "change": 3,
          "from": "f2",
          "id": "r1",
          "label": "part-of",
          "to": "f1",
          "utt": 1
        },
        {
          "change": 5,
          "from": "f3",
          "id": "r2",
          "label": "part-of",
          "to": "f2",
          "utt": 1
        },
        {
          "change": 7,
          "from": "f4",
          "id": "r3",
          "label": "part-of",
          "to": "f3",
          "utt": 1
        },
        {
          "change": 10,
          "from": "f5",
          "id": "r4",
          "label": "part-of",
          "to": "f1",
          "utt": 2
        },
        {
          "change": 12,
          "from": "f6",
          "id": "r5",
          "label": "part-of",
          "to": "f5",
          "utt": 2
        },
        {
          "change": 14,
          "from": "f7",
          "id": "r6",
          "label": "part-of",
          "to": "f6",
          "utt": 2
        },
        {
          "change": 15,
          "from": "f7",
          "id": "r7",
          "label": "realises",
          "to": "f4",
          "utt": 2
        }
      ]
    },
    {
      "changes": [
        {
          "op": "{\"op\":\"create\",\"id\":\"f1\",\"kind\":\"project\",\"body\":\"bike sharing\",\"format\":\"text\"}",
          "seq": 1,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f2\",\"kind\":\"vision\",\"body\":\"Vision\",\"format\":\"text\"}",
          "seq": 2,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r1\",\"from\":\"f2\",\"to\":\"f1\",\"label\":\"part-of\"}",
          "seq": 3,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f3\",\"kind\":\"section\",\"body\":\"Goal\",\"format\":\"text\"}",
          "seq": 4,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r2\",\"from\":\"f3\",\"to\":\"f2\",\"label\":\"part-of\"}",
          "seq": 5,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f4\",\"kind\":\"statement\",\"body\":\"Anyone unlocks a bike in ten seconds.\",\"format\":\"text\"}",
          "seq": 6,
          "utt": 1
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r3\",\"from\":\"f4\",\"to\":\"f3\",\"label\":\"part-of\"}",
          "seq": 7,
          "utt": 1
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f4\"]}",
          "seq": 8,
          "utt": 1
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f5\",\"kind\":\"functional\",\"body\":\"Functional\",\"format\":\"text\"}",
          "seq": 9,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r4\",\"from\":\"f5\",\"to\":\"f1\",\"label\":\"part-of\"}",
          "seq": 10,
          "utt": 2
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f6\",\"kind\":\"section\",\"body\":\"Map\",\"format\":\"text\"}",
          "seq": 11,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r5\",\"from\":\"f6\",\"to\":\"f5\",\"label\":\"part-of\"}",
          "seq": 12,
          "utt": 2
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f7\",\"kind\":\"statement\",\"body\":\"The app shows nearby bikes on a map.\",\"format\":\"text\"}",
          "seq": 13,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r6\",\"from\":\"f7\",\"to\":\"f6\",\"label\":\"part-of\"}",
          "seq": 14,
          "utt": 2
        },
        {
          "op": "{\"op\":\"relate\",\"id\":\"r7\",\"from\":\"f7\",\"to\":\"f4\",\"label\":\"realises\"}",
          "seq": 15,
          "utt": 2
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f7\"]}",
          "seq": 16,
          "utt": 2
        },
        {
          "op": "{\"op\":\"revise\",\"id\":\"f4\",\"body\":\"Anyone unlocks a bike in thirty seconds.\"}",
          "seq": 17,
          "utt": 3
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f4\"]}",
          "seq": 18,
          "utt": 3
        },
        {
          "op": "{\"op\":\"unrelate\",\"id\":\"r7\"}",
          "seq": 19,
          "utt": 4
        },
        {
          "op": "{\"op\":\"retract\",\"id\":\"f4\"}",
          "seq": 20,
          "utt": 4
        },
        {
          "op": "{\"op\":\"retract\",\"id\":\"f7\"}",
          "seq": 21,
          "utt": 4
        },
        {
          "op": "{\"op\":\"create\",\"id\":\"f8\",\"kind\":\"diagram\",\"body\":\"flowchart LR; A-->B\",\"format\":\"mermaid\"}",
          "seq": 22,
          "utt": 4
        },
        {
          "op": "{\"op\":\"focus\",\"ids\":[\"f8\"]}",
          "seq": 23,
          "utt": 4
        }
      ],
      "focus": [
        "f8"
      ],
      "fragments": [
        {
          "body": "bike sharing",
          "format": "text",
          "id": "f1",
          "kind": "project",
          "retracted": false,
          "versions": [
            {
              "body": "bike sharing",
              "change": 1,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Vision",
          "format": "text",
          "id": "f2",
          "kind": "vision",
          "retracted": false,
          "versions": [
            {
              "body": "Vision",
              "change": 2,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Goal",
          "format": "text",
          "id": "f3",
          "kind": "section",
          "retracted": false,
          "versions": [
            {
              "body": "Goal",
              "change": 4,
              "n": 1,
              "utt": 1
            }
          ]
        },
        {
          "body": "Anyone unlocks a bike in thirty seconds.",
          "format": "text",
          "id": "f4",
          "kind": "statement",
          "retracted": true,
          "versions": [
            {
              "body": "Anyone unlocks a bike in ten seconds.",
              "change": 6,
              "n": 1,
              "utt": 1
            },
            {
              "body": "Anyone unlocks a bike in thirty seconds.",
              "change": 17,
              "n": 2,
              "utt": 3
            }
          ]
        },
        {
          "body": "Functional",
          "format": "text",
          "id": "f5",
          "kind": "functional",
          "retracted": false,
          "versions": [
            {
              "body": "Functional",
              "change": 9,
              "n": 1,
              "utt": 2
            }
          ]
        },
        {
          "body": "Map",
          "format": "text",
          "id": "f6",
          "kind": "section",
          "retracted": false,
          "versions": [
            {
              "body": "Map",
              "change": 11,
              "n": 1,
              "utt": 2
            }
          ]
        },
        {
          "body": "The app shows nearby bikes on a map.",
          "format": "text",
          "id": "f7",
          "kind": "statement",
          "retracted": true,
          "versions": [
            {
              "body": "The app shows nearby bikes on a map.",
              "change": 13,
              "n": 1,
              "utt": 2
            }
          ]
        },
        {
          "body": "flowchart LR; A-->B",
          "format": "mermaid",
          "id": "f8",
          "kind": "diagram",
          "retracted": false,
          "versions": [
            {
              "body": "flowchart LR; A-->B",
              "change": 22,
              "n": 1,
              "utt": 4
            }
          ]
        }
      ],
      "log": [
        {
          "cause": null,
          "changes": [
            1,
            2,
            3,
            4,
            5,
            6,
            7,
            8
          ],
          "seq": 1,
          "state": "translated",
          "text": "New project: bike sharing. Vision: anyone unlocks a bike in ten seconds."
        },
        {
          "cause": null,
          "changes": [
            9,
            10,
            11,
            12,
            13,
            14,
            15,
            16
          ],
          "seq": 2,
          "state": "translated",
          "text": "Functionally, the app shows nearby bikes on a map."
        },
        {
          "cause": null,
          "changes": [
            17,
            18
          ],
          "seq": 3,
          "state": "translated",
          "text": "Ten seconds is too ambitious, make it thirty."
        },
        {
          "cause": null,
          "changes": [
            19,
            20,
            21,
            22,
            23
          ],
          "seq": 4,
          "state": "translated",
          "text": "The map relation is wrong. Retire the map statement; add a flow diagram."
        }
      ],
      "pending": false,
      "relations": [
        {
          "change": 3,
          "from": "f2",
          "id": "r1",
          "label": "part-of",
          "to": "f1",
          "utt": 1
        },
        {
          "change": 5,
          "from": "f3",
          "id": "r2",
          "label": "part-of",
          "to": "f2",
          "utt": 1
        },
        {
          "change": 7,
          "from": "f4",
          "id": "r3",
          "label": "part-of",
          "to": "f3",
          "utt": 1
        },
        {
          "change": 10,
          "from": "f5",
          "id": "r4",
          "label": "part-of",
          "to": "f1",
          "utt": 2
        },
        {
          "change": 12,
          "from": "f6",
          "id": "r5",
          "label": "part-of",
          "to": "f5",
          "utt": 2
        },
        {
          "change": 14,
          "from": "f7",
          "id": "r6",
          "label": "part-of",
          "to": "f6",
          "utt": 2
        }
      ]
    }
  ]
}"###;
