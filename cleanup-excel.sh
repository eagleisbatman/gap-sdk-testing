#!/bin/bash
cd /Users/eagleisbatman/digitalgreen_projects/GAP_PROTOTYPE/gap-sdk-testing/test-results
rm -f *.xlsx
echo "Deleted all Excel files"
ls *.xlsx 2>&1 | wc -l || echo "0 files remaining"

